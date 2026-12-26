import { defineScheduled } from "void";
import { and, db, eq, gt, lt, lte, sql } from "void/db";
import { receiptLifetime } from "../server/sms-receipts";
import { bookings, bookingSubmissions, smsReceipts } from "../db/schema";
import { configuredPair } from "../server/booking-profiles";
import { sendBookingSms, type Role } from "../server/booking-sms";
import { schedule } from "../shared/booking";

export const cron = "*/5 * * * *";
const retryDelay = 5 * 60_000;

export default defineScheduled(({ scheduledTime }) => runReminders(scheduledTime));

// Each side has its own claim so retries never repeat the other person's notice.
async function sendFinalNotices(role: Role, now: number, horizon: number) {
  const field = role === "guest" ? "guestFinalAt" : "hostFinalAt";
  const claimed = await db
    .update(bookings)
    .set({ remindAt: null, [field]: now + retryDelay })
    .where(
      and(
        gt(bookings.startsAt, now),
        lte(bookings.startsAt, horizon),
        eq(bookings.awaiting, "none"),
        lte(bookings[field], now),
      ),
    )
    .returning();
  for (const booking of claimed) {
    const result = await sendBookingSms(booking, role, "final");
    if (result !== "failed")
      await db
        .update(bookings)
        .set({ [field]: null })
        .where(and(eq(bookings.token, booking.token), eq(bookings.startsAt, booking.startsAt)));
  }
}

export async function runReminders(now: number) {
  await db
    .delete(bookingSubmissions)
    .where(lte(bookingSubmissions.submittedAt, now - receiptLifetime))
    .catch(() => console.error({ event: "booking_submission_cleanup_failed" }));
  await db
    .delete(smsReceipts)
    .where(lte(smsReceipts.attemptedAt, now - receiptLifetime))
    .catch(() => console.error({ event: "sms_receipt_cleanup_failed" }));
  if (!configuredPair()) return;
  const horizon = now + schedule.cutoffHours * 3600000;
  await Promise.all([
    sendFinalNotices("guest", now, horizon),
    sendFinalNotices("host", now, horizon),
  ]);
  const due = await db
    .update(bookings)
    .set({ remindAt: null })
    .where(and(lte(bookings.remindAt, now), gt(bookings.startsAt, horizon)))
    .returning();
  for (const booking of due) {
    const role = booking.awaiting === "host" ? "host" : "guest";
    const result = await sendBookingSms(booking, role, "reminder");
    if (result !== "failed") {
      await sendBookingSms(booking, role === "host" ? "guest" : "host", "reminder");
    } else {
      await db
        .update(bookings)
        .set({ remindAt: now + retryDelay })
        .where(and(eq(bookings.token, booking.token), eq(bookings.startsAt, booking.startsAt)));
    }
  }
  await db
    .delete(bookings)
    .where(lt(sql`${bookings.startsAt} + ${bookings.durationMinutes} * 60000`, now - 86400000));
}
