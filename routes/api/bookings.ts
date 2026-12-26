import { bodyLimit } from "hono/body-limit";
import { defineHandler } from "void";
import { and, db, eq, gt, ne, or, sql } from "void/db";
import { z } from "zod";
import { bookings, bookingSubmissions } from "../../db/schema";

import { ownCalendar, profileFor, other } from "../../server/booking-profiles";
import { sendBookingSms, type Booking } from "../../server/booking-sms";
import {
  bookingSlots,
  endsAt,
  type AgendaEntry,
  availableSlots,
  durations,
  cutoff,
  reminderTime,
  type Appointment,
  type Host,
} from "../../shared/booking";

const token = z.uuidv4();
type SubmissionOutcome = typeof bookingSubmissions.$inferInsert.outcome;
const time = z.int().positive();
const durationMinutes = z.int().refine((value) => durations.includes(value));
const answers = {
  noPersonalQuestions: z.literal(true),
  noPersonalDetails: z.literal(true),
  protection: z.boolean(),
};
const change = { token, startsAt: time, ...answers };
const request = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("book"),
    startsAt: time,
    durationMinutes,
    ...answers,
    note: z.string().trim().max(500),
    reminder: z.boolean(),
  }),
  z.strictObject({ action: z.literal("agenda") }),
  z.strictObject({ action: z.literal("view"), token }),
  z.strictObject({ action: z.literal("alternatives"), token }),
  z.strictObject({
    action: z.literal("confirm"),
    ...change,
    // Older tabs omit this field. Give them a specific refresh instruction below.
    reviewed: z.strictObject({ durationMinutes: time, theirs: z.boolean().nullable() }).optional(),
  }),
  z.strictObject({ action: z.literal("reschedule"), ...change, next: time, durationMinutes }),
]);

function appointmentStatus(
  { startsAt, awaiting }: Pick<Booking, "startsAt" | "awaiting">,
  role: "guest" | "host",
  now: number,
): Appointment["status"] {
  if (startsAt <= now) return awaiting === "none" ? "ongoing" : "unconfirmed";
  if (awaiting === "none") return "confirmed";
  return awaiting === role ? "respond" : "waiting";
}

async function summary(row: Booking, role: "guest" | "host"): Promise<Appointment> {
  const { host, startsAt, durationMinutes, hostProtection, guestProtection, note } = row;
  const mine = role === "host" ? hostProtection : guestProtection;
  const theirs = role === "host" ? guestProtection : hostProtection;
  // Previously accepted appointments stay confirmed without inventing answers.
  const status = appointmentStatus(row, role, Date.now());
  return {
    host,
    startsAt,
    durationMinutes,
    status,
    note,
    withName: (await profileFor(role === "host" ? other(host) : host)).name,
    protection: { mine, theirs },
    canReschedule: status === "respond",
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

const notEnded = (now: number) =>
  gt(sql`${bookings.startsAt} + ${bookings.durationMinutes} * 60000`, now);

async function availability(host: Host, replacing?: number) {
  const now = Date.now();
  const taken = await db
    .select({ startsAt: bookings.startsAt, durationMinutes: bookings.durationMinutes })
    .from(bookings)
    .where(notEnded(now));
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
  if (data.action === "agenda") {
    // Both verified participants share the schedule. Return only the caller’s own links.
    const rows = await db
      .select({
        startsAt: bookings.startsAt,
        durationMinutes: bookings.durationMinutes,
        host: bookings.host,
        awaiting: bookings.awaiting,
        token: bookings.token,
        hostToken: bookings.hostToken,
      })
      .from(bookings)
      .where(notEnded(now))
      .orderBy(bookings.startsAt);
    return c.json(
      rows.map((row): AgendaEntry => {
        const role = row.host === host ? "host" : "guest";
        return {
          startsAt: row.startsAt,
          durationMinutes: row.durationMinutes,
          token: role === "host" ? row.hostToken : row.token,
          status: appointmentStatus(row, role, now),
        };
      }),
    );
  }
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
    const guestNotice = await sendBookingSms(row, "guest", "book");
    if (guestNotice !== "sent") {
      await db.delete(bookings).where(eq(bookings.token, row.token));
      return c.json(
        {
          error: "Impossible d’envoyer l’invitation par texto. La plage a été libérée.",
        },
        502,
      );
    }
    const hostNotice = await sendBookingSms(row, "host", "book");
    return c.json(
      {
        host,
        startsAt,
        durationMinutes,
        notified: hostNotice === "sent",
        smsOk: hostNotice !== "failed",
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
  if (!row || endsAt(row.startsAt, row.durationMinutes) <= now)
    return c.json({ error: "Ce lien est invalide ou le rendez-vous est terminé ou annulé." }, 404);
  const role = row.host === host ? "host" : "guest";
  const info = await summary(row, role);
  if (data.action === "view") return c.json(info);

  // Only authenticated submissions for the caller's own invitation enter the journal.
  const record = async (outcome: SubmissionOutcome, movedTo?: number) => {
    if (data.action === "alternatives") return;
    await db
      .insert(bookingSubmissions)
      .values({
        participant: host,
        submittedAt: now,
        startsAt: row.startsAt,
        action: data.action,
        outcome,
        movedTo,
      })
      .catch(() => console.error({ event: "booking_submission_log_failed" }));
  };
  const reject = async (
    error: string,
    status: 403 | 409,
    outcome: "closed" | "stale" | "unavailable",
  ) => {
    await record(outcome);
    return c.json({ error }, status);
  };
  if (row.startsAt <= now) return reject("Le rendez-vous a déjà commencé.", 403, "closed");
  if (info.status === "waiting")
    return reject("L’autre personne doit répondre à ta proposition.", 403, "closed");
  if (data.action !== "confirm" && !info.canReschedule)
    return reject("Il n’est plus possible de déplacer ce rendez-vous.", 403, "closed");
  if (data.action === "alternatives") return c.json(await availability(host, row.startsAt));
  const stale = "Ce rendez-vous a changé. Rouvre ton invitation.";
  if (data.startsAt !== row.startsAt) return reject(stale, 409, "stale");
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
    if (info.status === "confirmed") {
      await record("unchanged");
      return c.json(info);
    }
    if (
      data.reviewed?.durationMinutes !== row.durationMinutes ||
      data.reviewed.theirs !== info.protection.theirs
    )
      return reject(
        "Actualise la page pour vérifier les deux réponses avant de confirmer.",
        409,
        "stale",
      );
    [updated] = await db
      .update(bookings)
      .set({ ...answer, awaiting: info.protection.theirs === null ? otherRole : "none" })
      .where(current)
      .returning();
  } else {
    if (data.next === row.startsAt || !bookingSlots(now).includes(data.next))
      return reject(conflict, 409, "unavailable");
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
    if (!updated) return reject(conflict, 409, "unavailable");
  }
  if (!updated) return reject(stale, 409, "stale");
  if (data.action === "reschedule") await record("moved", updated.startsAt);
  else await record(updated.awaiting === "none" ? "confirmed" : "waiting");
  const result = await summary(updated, role);
  // Within four hours the scheduled final notice handles delivery.
  if (data.action === "confirm" && result.status === "confirmed" && now >= cutoff(row.startsAt))
    return c.json(result);
  const event =
    data.action === "confirm" && result.status !== "confirmed" ? "reminder" : data.action;
  const notices = await Promise.all([
    sendBookingSms(updated, "guest", event),
    sendBookingSms(updated, "host", event),
  ]);
  return c.json({
    ...result,
    notified: notices.every((notice) => notice === "sent"),
    smsOk: !notices.includes("failed"),
  });
});
