import { bodyLimit } from "hono/body-limit";
import { defineHandler } from "void";
import { and, db, eq, gt, ne, or, sql } from "void/db";
import { z } from "zod";
import { bookings } from "../../db/schema";

import { ownCalendar, profileFor, other } from "../../server/booking-profiles";
import { notifyBooking, type Booking } from "../../server/booking-mail";
import {
  bookingSlots,
  availableSlots,
  durations,
  cutoff,
  reminderTime,
  type Appointment,
  type Host,
} from "../../shared/booking";

const token = z.uuidv4();
const time = z.int().positive();
const durationMinutes = z.int().refine((value) => durations.includes(value));
const change = { token, startsAt: time, protection: z.boolean() };
const request = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("book"),
    startsAt: time,
    durationMinutes,
    protection: z.boolean(),
    note: z.string().trim().max(500),
    reminder: z.boolean(),
  }),
  z.strictObject({ action: z.literal("view"), token }),
  z.strictObject({ action: z.literal("alternatives"), token }),
  z.strictObject({ action: z.literal("confirm"), ...change }),
  z.strictObject({ action: z.literal("reschedule"), ...change, next: time, durationMinutes }),
]);

async function summary(
  { host, startsAt, awaiting, durationMinutes, hostProtection, guestProtection }: Booking,
  role: "guest" | "host",
): Promise<Appointment> {
  const locked = Date.now() >= cutoff(startsAt);
  const mine = role === "host" ? hostProtection : guestProtection;
  const theirs = role === "host" ? guestProtection : hostProtection;
  // Previously accepted appointments stay confirmed without inventing answers.
  const status = awaiting === "none" ? "confirmed" : awaiting === role ? "respond" : "waiting";
  return {
    host,
    startsAt,
    durationMinutes,
    status,
    withName: (await profileFor(role === "host" ? other(host) : host)).name,
    protection: { mine, theirs },
    canReschedule: status !== "waiting" && !locked,
  };
}

const conflict = "Cette plage n’est plus disponible. Choisis une autre heure.";

const denied = { error: "Connecte-toi à ton compte pour accéder au calendrier privé." };

export const GET = defineHandler(async (c) => {
  c.header("Cache-Control", "private, no-store");
  const host = ownCalendar();
  if (!host) return c.json(denied, 401);
  return c.json(await availability(host));
});

async function availability(host: Host, replacing?: number) {
  const now = Date.now();
  const taken = await db
    .select({ startsAt: bookings.startsAt, durationMinutes: bookings.durationMinutes })
    .from(bookings)
    .where(gt(sql`${bookings.startsAt} + ${bookings.durationMinutes} * 60000`, now));
  return {
    invitee: await profileFor(other(host)),
    slots: availableSlots(now, taken, replacing),
    now,
  };
}

export const POST = defineHandler(bodyLimit({ maxSize: 4096 }), async (c) => {
  c.header("Cache-Control", "private, no-store");
  const host = ownCalendar();
  if (!host) return c.json(denied, 401);
  if (
    c.req.header("Origin") !== new URL(c.req.url).origin ||
    c.req.header("Content-Type")?.split(";")[0] !== "application/json"
  )
    return c.json({ error: "Utilise le calendrier du camping." }, 403);

  const parsed = request.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success)
    return c.json({ error: "Vérifie les renseignements et le lien de ton invitation." }, 400);
  const data = parsed.data;
  const now = Date.now();
  if (data.action === "book") {
    if (!bookingSlots(now).includes(data.startsAt)) return c.json({ error: conflict }, 409);
    const rate = await c.env.RATE_LIMITER.limit({ key: "book:" + host });
    if (!rate.success) return c.json({ error: "Trop de demandes. Réessaie dans une minute." }, 429);
    const { startsAt, durationMinutes, note, reminder } = data;
    const [row] = await db
      .insert(bookings)
      .values({
        host,
        startsAt,
        durationMinutes,
        hostProtection: data.protection,
        note,
        reminder,
        token: crypto.randomUUID(),
        hostToken: crypto.randomUUID(),
        remindAt: reminder ? reminderTime(startsAt, now) : null,
      })
      .onConflictDoNothing()
      .returning();
    if (!row) return c.json({ error: conflict }, 409);
    const guestNotice = await notifyBooking(row, "guest", "book");
    if (!guestNotice.notified) {
      await db.delete(bookings).where(eq(bookings.token, row.token));
      return c.json(
        {
          error:
            "Impossible d’envoyer l’invitation. La plage a été libérée. Réessaie dans un instant.",
        },
        502,
      );
    }
    const hostNotice = await notifyBooking(row, "host", "book");
    return c.json(
      {
        host,
        startsAt,
        durationMinutes,
        notified: hostNotice.notified,
        smsOk: guestNotice.smsOk && hostNotice.smsOk,
      },
      201,
    );
  }

  // A forwarded link is useless without the matching participant’s session.
  const byToken = or(
    and(eq(bookings.host, host), eq(bookings.hostToken, data.token)),
    and(ne(bookings.host, host), eq(bookings.token, data.token)),
  );
  const row = await db.select().from(bookings).where(byToken).get();
  if (!row || row.startsAt <= now)
    return c.json({ error: "Ce lien est invalide ou le rendez-vous est terminé ou annulé." }, 404);
  const role = row.host === host ? "host" : "guest";
  const info = await summary(row, role);
  if (data.action === "view") return c.json(info);
  if (info.status === "waiting")
    return c.json({ error: "L’autre personne doit répondre à ta proposition." }, 403);
  if (data.action !== "confirm" && !info.canReschedule)
    return c.json(
      {
        error: "Il n’est plus possible de déplacer ce rendez-vous.",
      },
      403,
    );
  if (data.action === "alternatives") return c.json(await availability(host, row.startsAt));
  const stale = "Ce rendez-vous a changé. Rouvre ton invitation.";
  if (data.startsAt !== row.startsAt) return c.json({ error: stale }, 409);
  const current = and(
    byToken,
    eq(bookings.startsAt, row.startsAt),
    eq(bookings.awaiting, row.awaiting),
  );
  const answer =
    role === "host" ? { hostProtection: data.protection } : { guestProtection: data.protection };
  const otherRole = role === "host" ? "guest" : "host";
  let updated;
  if (data.action === "confirm") {
    if (info.status === "confirmed") return c.json(info);
    [updated] = await db
      .update(bookings)
      .set({ ...answer, awaiting: info.protection.theirs === null ? otherRole : "none" })
      .where(current)
      .returning();
  } else {
    if (data.next === row.startsAt || !bookingSlots(now).includes(data.next))
      return c.json({ error: conflict }, 409);
    // The D1 trigger ignores a conflicting move, keeping the old interval intact.
    [updated] = await db
      .update(bookings)
      .set({
        startsAt: data.next,
        durationMinutes: data.durationMinutes,
        // The other participant must answer again for the new time.
        hostProtection: role === "host" ? data.protection : null,
        guestProtection: role === "guest" ? data.protection : null,
        awaiting: otherRole,
        remindAt: row.reminder ? reminderTime(data.next, now) : null,
      })
      .where(current)
      .returning();
    if (!updated) return c.json({ error: conflict }, 409);
  }
  if (!updated) return c.json({ error: stale }, 409);
  const result = await summary(updated, role);
  // Once the time is locked, the scheduled final notice handles delivery.
  if (data.action === "confirm" && result.status === "confirmed" && !result.canReschedule)
    return c.json(result);
  const old = data.action === "reschedule" ? row.startsAt : undefined;
  const event =
    data.action === "confirm" && result.status !== "confirmed" ? "reminder" : data.action;
  const notices = await Promise.all([
    notifyBooking(updated, "guest", event, old),
    notifyBooking(updated, "host", event, old),
  ]);
  return c.json({
    ...result,
    notified: notices.every((n) => n.notified),
    smsOk: notices.every((n) => n.smsOk),
  });
});
