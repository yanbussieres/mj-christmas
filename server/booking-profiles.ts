import { parsePhoneNumberFromString } from "libphonenumber-js/min";
import { getUser } from "void/auth";
import { db, eq } from "void/db";
import { env } from "void/env";
import { bookingProfiles } from "../db/schema";
import { hosts, type Host } from "../shared/booking";

export function canadianNumber(input?: string) {
  if (!input) return null;
  const phone = parsePhoneNumberFromString(input, { defaultCountry: "CA", extract: false });
  return phone?.country === "CA" && !phone.ext && phone.isValid() ? phone.number : null;
}

export const other = (host: Host): Host => (host === "MJ" ? "Yan" : "MJ");
export const hostEmail = (host: Host) => (host === "Yan" ? env.OWNER_EMAIL : env.MJ_EMAIL);
export const hostPhone = (host: Host) =>
  canadianNumber(host === "Yan" ? env.OWNER_SMS_NUMBER : env.MJ_SMS_NUMBER);

// Only server configuration associates a verified account with a phone.
// Never derive a participant or a destination from form fields or profile data.
export function configuredPair() {
  const mj = hostPhone("MJ"),
    yan = hostPhone("Yan");
  return Boolean(
    mj &&
    yan &&
    mj !== yan &&
    env.OWNER_EMAIL &&
    env.MJ_EMAIL &&
    env.OWNER_EMAIL.toLowerCase() !== env.MJ_EMAIL.toLowerCase(),
  );
}

export function ownCalendar() {
  const user = getUser();
  if (!user?.emailVerified || !configuredPair()) return null;
  return hosts.find((host) => hostEmail(host).toLowerCase() === user.email.toLowerCase()) ?? null;
}

export async function profileFor(host: Host) {
  const profile = await db
    .select()
    .from(bookingProfiles)
    .where(eq(bookingProfiles.host, host))
    .get();
  return {
    host,
    name: profile?.name ?? (host === "MJ" ? "Marie-Jade" : "Yan"),
    photo: profile?.photo ?? null,
  };
}

export async function savedPhone(host: Host) {
  if (!configuredPair()) return null;
  const profile = await db
    .select({ consent: bookingProfiles.smsConsentAt })
    .from(bookingProfiles)
    .where(eq(bookingProfiles.host, host))
    .get();
  return profile && !profile.consent ? null : hostPhone(host);
}
