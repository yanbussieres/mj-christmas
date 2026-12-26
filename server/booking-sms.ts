import { canadianNumber, other, savedPhone } from "./booking-profiles";
import { env } from "void/env";
import type { Booking, BookingEvent, Role } from "./booking-mail";
import { schedule, durationLabel, endsAt } from "../shared/booking";

export function smsEnabled() {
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
export async function sendBookingSms(booking: Booking, role: Role, event: BookingEvent) {
  if (!smsEnabled()) return "skipped";
  const number = await savedPhone(role === "host" ? booking.host : other(booking.host));
  if (!number) return "skipped";
  const action =
    event === "final"
      ? "Il n’est plus possible de l’annuler ou de le déplacer."
      : booking.awaiting === role
        ? "Confirme ou propose une autre heure avec le lien reçu par courriel."
        : booking.awaiting === "none"
          ? "À bientôt!"
          : "En attente de réponse.";
  const text = `Camping à MJ · ${labels[event]} le ${date.formatRange(booking.startsAt, endsAt(booking.startsAt, booking.durationMinutes))} · ${durationLabel(booking.durationMinutes)} (Québec). ${action} STOP pour arrêter.`;
  return submitSms(number, text);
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

async function submitSms(number: string, text: string) {
  const to = canadianNumber(number);
  if (!to || to === env.TELNYX_FROM_NUMBER) return "failed";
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
    if (response.ok) return "sent";
    console.error({ event: "booking_sms_rejected", status: response.status });
  } catch {
    console.error({ event: "booking_sms_unconfirmed" });
  }
  return "failed";
}
