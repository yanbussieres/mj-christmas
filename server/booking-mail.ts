import { sendBookingSms } from "./booking-sms";
import { sendEmail } from "void/email";
import { hostEmail, other, configuredPair } from "./booking-profiles";
import type { bookings } from "../db/schema";
import {
  bookingPath,
  appointmentRange,
  appointmentDate,
  cutoff,
  schedule,
} from "../shared/booking";

export type Booking = typeof bookings.$inferSelect;

const subjects = {
  book: "Nouveau rendez-vous",
  confirm: "Rendez-vous confirmé",
  reschedule: "Nouvelle heure proposée",
  reminder: "Rappel de rendez-vous",
  final: "Ton rendez-vous est confirmé et définitif",
};

export type BookingEvent = keyof typeof subjects;
export type Role = "guest" | "host";

// Only the initial email is required even when Telnyx accepts the SMS.
// It gives each participant their own private link for all future changes.
export async function notifyBooking(
  booking: Booking,
  role: Role,
  event: BookingEvent,
  oldTime?: number,
) {
  if (!configuredPair()) return { notified: false, smsOk: false };
  const sms = await sendBookingSms(booking, role, event);
  const notified =
    (sms === "sent" && event !== "book") || (await sendBookingEmail(booking, role, event, oldTime));
  return { notified, smsOk: sms !== "failed" };
}

async function sendBookingEmail(
  booking: Booking,
  role: Role,
  event: BookingEvent,
  oldTime?: number,
) {
  const { host, startsAt, token, hostToken, awaiting } = booking;
  const subject = subjects[event] + " · Calendrier de " + host;
  const text = [
    subject,
    appointmentRange(startsAt, booking.durationMinutes) + " (heure du Québec)",
  ];
  if (oldTime) text.push("Rendez-vous annulé et remplacé : " + appointmentDate(oldTime));
  if (booking.note) text.push("", "Mot de la personne qui invite", booking.note);
  if (booking.remindAt && role === "guest" && event !== "reminder")
    text.push("Rappel " + schedule.reminderHours + " h avant.");
  if (event === "final") {
    text.push(
      "",
      "Ton rendez-vous est maintenant confirmé. Il n’est plus possible de l’annuler ou de le déplacer. À bientôt!",
    );
  } else
    text.push(
      "",
      awaiting === role
        ? "Confirme cette heure ou propose une autre plage."
        : awaiting === "none"
          ? "Rendez-vous confirmé. Pour annuler, propose une autre plage."
          : "En attente de la réponse de l’autre personne.",
      "Le " +
        appointmentDate(cutoff(startsAt)) +
        " (heure du Québec), l’heure sera fixe, même sans réponse. Deux réponses sont requises pour confirmer une nouvelle proposition.",
      "",
      "Ton lien privé",
      "https://camping.christmas" +
        bookingPath +
        "#invitation=" +
        (role === "host" ? hostToken : token),
    );
  try {
    if (
      (
        await sendEmail({
          to: hostEmail(role === "host" ? host : other(host)),
          subject,
          text: text.join("\n"),
        })
      ).ok
    )
      return true;
  } catch {
    // Never log the contact details or management links.
  }
  console.error({ event: "booking_mail_failed", role, subject });
  return false;
}
