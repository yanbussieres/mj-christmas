import { bodyLimit } from "hono/body-limit";
import { defineHandler } from "void";

import { db, eq } from "void/db";
import { z } from "zod";
import { bookingProfiles } from "../../db/schema";
import { ownCalendar, hostPhone, savedPhone } from "../../server/booking-profiles";
import { sendTestSms, smsEnabled } from "../../server/booking-sms";

const update = z.strictObject({
  action: z.literal("save"),
  name: z.string().trim().min(1).max(48),
  consent: z.boolean(),
  photo: z.string().max(90000).startsWith("data:image/webp;base64,UklGR").nullable(),
});
export const GET = defineHandler(async (c) => {
  c.header("Cache-Control", "no-store");
  const host = ownCalendar();
  if (!host) return c.json({ error: "Connecte-toi pour accéder à ton profil." }, 401);
  const row = await db.select().from(bookingProfiles).where(eq(bookingProfiles.host, host)).get();
  return c.json({
    canViewLogs: host === "Yan",
    name: row?.name ?? (host === "MJ" ? "Marie-Jade" : "Yan"),
    photo: row?.photo ?? null,
    phone: "••• ••• " + hostPhone(host)!.slice(-4),
    consent: row ? Boolean(row.smsConsentAt) : true,
    smsEnabled: smsEnabled(),
  });
});

export const POST = defineHandler(bodyLimit({ maxSize: 100000 }), async (c) => {
  c.header("Cache-Control", "no-store");
  const host = ownCalendar();
  if (!host) return c.json({ error: "Connecte-toi pour accéder à ton profil." }, 401);
  if (
    c.req.header("Origin") !== new URL(c.req.url).origin ||
    c.req.header("Content-Type")?.split(";")[0] !== "application/json"
  )
    return c.json({ error: "Utilise ton compte au camping." }, 403);
  const data = await c.req.json().catch(() => null);
  if (z.strictObject({ action: z.literal("test") }).safeParse(data).success) {
    const phone = await savedPhone(host);
    if (!phone || !smsEnabled())
      return c.json({ error: "Active les textos et enregistre ton profil avant l’essai." }, 400);
    const limit = await c.env.RATE_LIMITER.limit({ key: "sms-test:" + host });
    if (!limit.success)
      return c.json({ error: "Attends une minute avant de refaire un essai." }, 429);
    if (!(await sendTestSms(phone)))
      return c.json({ error: "L’envoi du texto n’a pas pu être confirmé." }, 502);
    if (import.meta.env.DEV)
      return c.json({ message: "Texto d’essai ajouté à la boîte locale. Aucun envoi réel." });
    return c.json({ message: "Telnyx a accepté le texto d’essai. Vérifie ton cellulaire." });
  }
  const parsed = update.safeParse(data);
  if (!parsed.success) return c.json({ error: "Vérifie ton nom et ta photo." }, 400);
  const { name, photo, consent } = parsed.data;
  const fields = { name, photo, smsConsentAt: consent ? Date.now() : null };
  await db
    .insert(bookingProfiles)
    .values({ host, ...fields })
    .onConflictDoUpdate({ target: bookingProfiles.host, set: fields });
  return c.json({ message: "Profil enregistré." });
});
