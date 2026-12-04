import { generateRequestDetails } from "web-push";
import { z } from "zod";
import { db } from "void/db";
import { and, eq, gt, ne } from "drizzle-orm";
import { env } from "void/env";
import { queues } from "void/queues";
import { pushSubscriptions } from "../db/schema";
import { isAllowedEmail } from "./auth-policy";

// Endpoints come from PushManager, but registration is still an untrusted request.
export function trustedPushEndpoint(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"].includes(
        url.hostname,
      )
    );
  } catch {
    return false;
  }
}
export const pushSubscriptionSchema = z.object({
  endpoint: z.url().max(2048).refine(trustedPushEndpoint),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({ p256dh: z.base64url().length(87), auth: z.base64url().length(22) }),
});
export type PushJob = {
  subscriptionId: string;
  userId: string;
  sessionId: string;
  eventId: string;
  channel: "chat" | "checkers";
  body: string;
  createdAt: number;
};
export function pushConfigured() {
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
}
export async function subscriptionId(endpoint: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function activeSubscriptions() {
  const { sessionTable, userTable } = await import("@auth-schema");
  return db
    .select({ entry: pushSubscriptions, email: userTable.email })
    .from(pushSubscriptions)
    .innerJoin(
      sessionTable,
      and(
        eq(pushSubscriptions.sessionId, sessionTable.id),
        eq(pushSubscriptions.userId, sessionTable.userId),
      ),
    )
    .innerJoin(userTable, eq(userTable.id, sessionTable.userId))
    .where(gt(sessionTable.expiresAt, new Date()));
}
export async function queueActivity(
  input: Pick<PushJob, "eventId" | "channel" | "body"> & {
    excludeUserId?: string;
    recipientEmail?: string;
  },
) {
  if (!pushConfigured()) return;
  // The game/chat event has already been committed. A push failure must never undo it.
  try {
    const subscriptions = await activeSubscriptions();
    for (const { entry, email } of subscriptions) {
      if (
        !isAllowedEmail(email, env) ||
        entry.userId === input.excludeUserId ||
        (input.recipientEmail && email.toLowerCase() !== input.recipientEmail.toLowerCase())
      )
        continue;
      await queues["mj-christmas-push"].send({
        subscriptionId: entry.id,
        userId: entry.userId,
        sessionId: entry.sessionId,
        eventId: input.eventId,
        channel: input.channel,
        body: input.body,
        createdAt: Date.now(),
      });
    }
  } catch {
    console.error("push_enqueue_failed", { channel: input.channel, eventId: input.eventId });
  }
}
export async function deliverPush(job: PushJob) {
  if (Date.now() - job.createdAt > 300_000) return;
  const subscriptions = await activeSubscriptions();
  const record = subscriptions.find(
    ({ entry }) =>
      entry.id === job.subscriptionId &&
      entry.userId === job.userId &&
      entry.sessionId === job.sessionId,
  );
  if (!record || !isAllowedEmail(record.email, env) || record.entry.lastEvent === job.eventId)
    return;
  if (!pushConfigured()) throw new Error("Push configuration unavailable");
  const entry = record.entry;
  if (!trustedPushEndpoint(entry.subscription.endpoint)) return;
  const request = generateRequestDetails(
    entry.subscription,
    JSON.stringify({
      channel: job.channel,
      body: job.body,
      eventId: job.eventId,
      title: job.channel === "chat" ? "La jasette du camping" : "Les dames · MJ et Yan",
    }),
    {
      TTL: 300,
      urgency: "normal",
      topic: `camping-${job.channel}`,
      vapidDetails: {
        subject: "mailto:cadeaux@camping.christmas",
        publicKey: env.VAPID_PUBLIC_KEY!,
        privateKey: env.VAPID_PRIVATE_KEY!,
      },
    },
  );
  // Use the vendor's encryption/VAPID implementation with Workers' native fetch.
  const response = await fetch(request.endpoint, {
    method: request.method,
    headers: request.headers,
    body: request.body ? Uint8Array.from(request.body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  await response.body?.cancel();
  const sameOwner = and(
    eq(pushSubscriptions.id, entry.id),
    eq(pushSubscriptions.sessionId, job.sessionId),
    eq(pushSubscriptions.userId, job.userId),
  );
  if (response.status === 404 || response.status === 410) {
    await db.delete(pushSubscriptions).where(sameOwner);
  } else if (!response.ok) {
    throw new Error(`Push provider status ${response.status}`);
  } else {
    await db.update(pushSubscriptions).set({ lastEvent: job.eventId }).where(sameOwner);
  }
}
export async function saveSubscription(
  subscription: z.infer<typeof pushSubscriptionSchema>,
  userId: string,
  sessionId: string,
) {
  const id = await subscriptionId(subscription.endpoint);
  // Prune revoked sessions for this account, without touching its other signed-in devices.
  const { sessionTable } = await import("@auth-schema");
  const active = await db
    .select({ id: sessionTable.id })
    .from(sessionTable)
    .where(and(eq(sessionTable.userId, userId), gt(sessionTable.expiresAt, new Date())));
  const existing = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  for (const entry of existing) {
    if (!active.some((session) => session.id === entry.sessionId))
      await db
        .delete(pushSubscriptions)
        .where(and(eq(pushSubscriptions.id, entry.id), eq(pushSubscriptions.userId, userId)));
  }
  const data = { id, userId, sessionId, subscription, updatedAt: Date.now() };
  await db
    .insert(pushSubscriptions)
    .values(data)
    .onConflictDoUpdate({ target: pushSubscriptions.id, set: data });
  // A browser can have only one push subscription for this service worker.
  await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.sessionId, sessionId), ne(pushSubscriptions.id, id)));
  return id;
}
