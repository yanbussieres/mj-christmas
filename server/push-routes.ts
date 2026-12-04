import type { CloudBindings } from "void";
import type { RateLimit } from "@cloudflare/workers-types";
import { Hono } from "hono";
import { getUser, getSession } from "void/auth";
import { db } from "void/db";
import { and, eq } from "drizzle-orm";
import { env } from "void/env";
import { z } from "zod";
import { queues } from "void/queues";
import { pushSubscriptions } from "../db/schema";
import { pushConfigured, pushSubscriptionSchema, saveSubscription, subscriptionId } from "./push";

export const pushRoutes = new Hono<{ Bindings: CloudBindings }>();
// Mounted behind the app's authentication, same-origin and request-size checks.
pushRoutes.get("/config", (c) =>
  c.json({ publicKey: pushConfigured() ? env.VAPID_PUBLIC_KEY : null }),
);
pushRoutes.post("/subscribe", async (c) => {
  const user = getUser();
  const session = getSession()?.session;
  if (!user || !session) return c.json({ error: "Reconnecte-toi pour activer les alertes." }, 401);
  if (!pushConfigured())
    return c.json({ error: "Les alertes ne sont pas encore disponibles." }, 503);
  const parsed = pushSubscriptionSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Cet abonnement aux alertes est invalide." }, 400);
  await saveSubscription(parsed.data, user.id, session.id);
  return c.json({ ok: true });
});
const endpointSchema = z.object({ endpoint: z.url().max(2048) });
const testSchema = endpointSchema.extend({
  channel: z.enum(["chat", "checkers"]).default("chat"),
});
pushRoutes.post("/unsubscribe", async (c) => {
  const parsed = endpointSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Abonnement invalide." }, 400);
  await db
    .delete(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.id, await subscriptionId(parsed.data.endpoint)),
        eq(pushSubscriptions.userId, getUser()!.id),
      ),
    );
  return c.json({ ok: true });
});
pushRoutes.post("/test", async (c) => {
  const limit = await (c.env.RATE_LIMITER as RateLimit).limit({
    key: `push-test:${getUser()!.id}`,
  });
  if (!limit.success) return c.json({ error: "Attends une minute avant un autre test." }, 429);
  const parsed = testSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Abonnement invalide." }, 400);
  const entry = await db
    .select()
    .from(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.id, await subscriptionId(parsed.data.endpoint)),
        eq(pushSubscriptions.userId, getUser()!.id),
        eq(pushSubscriptions.sessionId, getSession()!.session.id),
      ),
    )
    .get();
  if (!entry) return c.json({ error: "Active d’abord les alertes sur cet appareil." }, 404);
  await queues["mj-christmas-push"].send(
    {
      subscriptionId: entry.id,
      userId: entry.userId,
      sessionId: entry.sessionId,
      eventId: `test:${crypto.randomUUID()}`,
      channel: parsed.data.channel,
      body: "Ça fonctionne! Les alertes du camping peuvent te rejoindre même quand l’onglet est fermé.",
      createdAt: Date.now(),
    },
    { delaySeconds: 10 },
  );
  return c.json({ ok: true });
});
