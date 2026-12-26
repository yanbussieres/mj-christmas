import { canadianNumber, hostPhone, other, savedPhone } from "./booking-profiles";
import { saveReceipt } from "./sms-receipts";
import { env } from "void/env";
import type { bookings } from "../db/schema";
import { bookingPath, schedule, durationLabel, endsAt } from "../shared/booking";

export type Booking = typeof bookings.$inferSelect;
export type Role = "guest" | "host";

export function smsEnabled() {
  if (import.meta.env.DEV) return true;
  return Boolean(
    env.TELNYX_API_KEY && env.TELNYX_FROM_NUMBER && canadianNumber(env.TELNYX_FROM_NUMBER),
  );
}

const labels = {
  book: "Invitation",
  confirm: "Rendez-vous confirmé",
  reschedule: "Nouvelle proposition",
  reminder: "Rappel",
  final: "Rendez-vous confirmé",
};
const date = new Intl.DateTimeFormat("fr-CA", {
  timeZone: schedule.timeZone,
  dateStyle: "short",
  timeStyle: "short",
});

// Management credentials and guest-provided text stay out of SMS.
export async function sendBookingSms(booking: Booking, role: Role, event: keyof typeof labels) {
  if (!smsEnabled()) return "failed";
  const number = await savedPhone(role === "host" ? booking.host : other(booking.host));
  if (!number) return "skipped";
  const action =
    event === "final"
      ? "Il n’est plus possible de l’annuler ou de le déplacer."
      : booking.awaiting === role
        ? `Confirme ou propose une autre heure sur https://camping.christmas${bookingPath}.`
        : booking.awaiting === "none"
          ? "L’heure et la durée sont fixes."
          : "En attente de réponse.";
  const text = `Camping à MJ · ${labels[event]} le ${date.formatRange(booking.startsAt, endsAt(booking.startsAt, booking.durationMinutes))} · ${durationLabel(booking.durationMinutes)} (Québec). ${action} STOP pour arrêter.`;
  return submitSms(number, text, {
    title: labels[event],
    action,
    startsAt: booking.startsAt,
    durationMinutes: booking.durationMinutes,
  });
}

export async function sendPlaybackNotice() {
  const phone = await savedPhone("Yan");
  if (!phone || !smsEnabled()) return;
  await submitSms(
    phone,
    "Camping à MJ · La lecture de la vidéo « Suspendu jusqu’à nouvel ordre » a commencé sur le compte de Marie-Jade. STOP pour arrêter.",
    undefined,
    "Lecture de la vidéo",
  );
}

export async function sendTestSms(phone: string) {
  return (
    smsEnabled() &&
    (await submitSms(
      phone,
      "Camping à MJ · Ceci est un texto d’essai. Aucun rendez-vous n’a été créé. Réponds STOP pour arrêter.",
    )) === "sent"
  );
}

async function submitSms(
  number: string,
  text: string,
  appointment?: { title: string; action: string; startsAt: number; durationMinutes: number },
  title = appointment?.title ?? "Texto d’essai",
) {
  const to = canadianNumber(number);
  if (!to || to === env.TELNYX_FROM_NUMBER) return "failed";
  // The assets binding loops back to Vite, including for scheduled reminders.
  // A capture failure must never fall through to Telnyx.
  if (import.meta.env.DEV) {
    try {
      const assets = env.ASSETS as Fetcher;
      const response = await assets.fetch("http://localhost/__dev/sms", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-SMS-Inbox": "capture" },
        body: JSON.stringify({
          recipient: hostPhone("MJ") === to ? "MJ" : "Yan",
          lastFour: to.slice(-4),
          text,
          appointment,
        }),
        signal: AbortSignal.timeout(5000),
      });
      return response.status === 204 ? "sent" : "failed";
    } catch {
      return "failed";
    }
  }
  try {
    const response = await fetch("https://api.telnyx.com/v2/messages", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + env.TELNYX_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: env.TELNYX_FROM_NUMBER, to, text }),
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    });
    await saveReceipt(to, title, response);
    if (response.ok) return "sent";
    console.error({ event: "booking_sms_rejected", status: response.status });
  } catch {
    await saveReceipt(to, title);
    console.error({ event: "booking_sms_unconfirmed" });
  }
  return "failed";
}
