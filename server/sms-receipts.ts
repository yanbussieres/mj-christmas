import { db } from "void/db";
import { env } from "void/env";
import { smsReceipts } from "../db/schema";
import { hostPhone } from "./booking-profiles";

export const receiptLifetime = 10 * 86400000;

// Redact before storage as well as when showing live Telnyx records.
export function maskText(text: string) {
  const safe = env.TELNYX_API_KEY ? text.replaceAll(env.TELNYX_API_KEY, "•••") : text;
  return safe.replace(
    /(?<![\w-])(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?(\d{4})(?![\w-])/g,
    "••• $1",
  );
}

export function maskedJSON(payload: unknown) {
  return JSON.stringify(
    payload,
    (key, value: unknown) => {
      if (/authorization|token|secret|api.?key|webhook.*url|failover.*url/i.test(key)) return "•••";
      return typeof value === "string" ? maskText(value) : value;
    },
    2,
  );
}

export async function saveReceipt(to: string, title: string, response?: Response) {
  // A logging failure must never cause a second send or change the email fallback.
  try {
    const payload = response ? await response.json().catch(() => null) : null;
    await db.insert(smsReceipts).values({
      attemptedAt: Date.now(),
      recipient: to === hostPhone("MJ") ? "MJ" : "Yan",
      title,
      statusCode: response?.status ?? null,
      response: JSON.parse(maskedJSON(payload)),
    });
  } catch {
    console.error({ event: "sms_receipt_unavailable" });
  }
}
