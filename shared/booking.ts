import { TZDateMini } from "@date-fns/tz";

export const bookingPath = "/rendez-vous";
export const hosts = ["MJ", "Yan"] as const;
export type Host = (typeof hosts)[number];
export const schedule = {
  timeZone: "America/Toronto",
  daysAhead: 60,
  durationStep: 240,
  maxMinutes: 72 * 60,
  reminderHours: 12,
  cutoffHours: 4,
};
export const durations = Array.from(
  { length: schedule.maxMinutes / schedule.durationStep },
  (_, i) => (i + 1) * schedule.durationStep,
);
export type Interval = { startsAt: number; durationMinutes: number };
export type AgendaEntry = Interval & {
  token: string;
  status: Appointment["status"];
};
export type Appointment = Interval & {
  host: Host;
  status: "confirmed" | "waiting" | "respond" | "ongoing" | "unconfirmed";
  note: string;
  canReschedule: boolean;
  protection: { mine: boolean | null; theirs: boolean | null };
  notified?: boolean;
  smsOk?: boolean;
  withName: string;
};
export type CalendarProfile = { host: Host; name: string; photo: string | null };
export type Availability = {
  invitee: CalendarProfile;
  slots: { startsAt: number; maxMinutes: number }[];
  now: number;
};

const hour = 3600000;
export const cutoff = (startsAt: number) => startsAt - schedule.cutoffHours * hour;
export function reminderTime(startsAt: number, now: number) {
  const due = startsAt - schedule.reminderHours * hour;
  return due > now ? due : null;
}

export const localDate = (time: number) => new TZDateMini(time, schedule.timeZone);
const when = new Intl.DateTimeFormat("fr-CA", {
  timeZone: schedule.timeZone,
  dateStyle: "full",
  timeStyle: "short",
});
export const appointmentDate = (time: number) => when.format(time);

export const endsAt = (start: number, minutes: number) => start + minutes * 60000;
export const durationLabel = (minutes: number) =>
  minutes % 60 === 0 ? minutes / 60 + " h" : minutes + " min";
export const appointmentRange = (start: number, minutes: number) =>
  when.formatRange(start, endsAt(start, minutes)) + " · " + durationLabel(minutes);

// Count actual hours, even on the 23- and 25-hour days in Québec.
export function bookingSlots(now: number) {
  const day = localDate(now);
  day.setHours(0, 0, 0, 0);
  const first = day.getTime();
  day.setDate(day.getDate() + schedule.daysAhead);
  const slots: number[] = [];
  for (let start = first; start < day.getTime(); start += hour)
    if (now < cutoff(start)) slots.push(start);
  return slots;
}

// Return only the time that can be booked at each start, never details of other invitations.
export function availableSlots(
  now: number,
  busy: Interval[],
  replacing?: number,
): Availability["slots"] {
  const sorted = busy
    .filter((b) => b.startsAt !== replacing)
    .sort((a, b) => a.startsAt - b.startsAt);
  const slots: Availability["slots"] = [];
  let i = 0;
  for (const start of bookingSlots(now)) {
    if (start === replacing) continue;
    while (i < sorted.length && endsAt(sorted[i].startsAt, sorted[i].durationMinutes) <= start) i++;
    const freeMinutes =
      i < sorted.length ? (sorted[i].startsAt - start) / 60000 : schedule.maxMinutes;
    const maxMinutes = Math.min(
      schedule.maxMinutes,
      Math.floor(freeMinutes / schedule.durationStep) * schedule.durationStep,
    );
    if (maxMinutes >= schedule.durationStep) slots.push({ startsAt: start, maxMinutes });
  }
  return slots;
}
