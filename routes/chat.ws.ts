import { sessionTable, userTable } from "@auth-schema";
import { queueActivity } from "../server/push";
import { getSession } from "void/auth";
import { db, and, eq, gt } from "void/db";
import { defineRoom, type RoomContext } from "void/ws";
import { ai } from "void/ai";
import { chefMessages, mentionsChef } from "../server/chef-context";
import { z } from "zod";
import { isAllowedEmail } from "../server/auth-policy";

export const chatMessageSchema = z.object({
  id: z.uuid(),
  text: z.string().min(1).max(1600),
  userId: z.string().min(1),
  name: z.enum(["MJ", "Yan", "Étienne du camping · IA", "Et-IA-nne"]),
  createdAt: z.iso.datetime(),
  sequence: z.number().int().positive(),
});
const participant = z.enum(["MJ", "Yan"]);
export const clientMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("chat.message"),
    id: z.uuid(),
    text: z.string().trim().min(1).max(1000),
  }),
  z.strictObject({ type: z.literal("chat.typing"), active: z.boolean() }),
]);
const presenceSchema = z.object({
  userId: z.string(),
  name: participant,
  typingMs: z.number().nonnegative(),
});
const serverMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("chat.presence"), people: z.array(presenceSchema).max(2) }),
  z.object({ type: z.literal("chat.history"), messages: z.array(chatMessageSchema).max(100) }),
  z.object({ type: z.literal("chat.message"), message: chatMessageSchema }),
  z.object({ type: z.literal("chat.error"), message: z.string() }),
  z.object({
    type: z.literal("chat.chef-status"),
    requestId: z.uuid(),
    status: z.enum(["thinking", "error", "done"]),
    message: z.string(),
  }),
]);
const connectionStateSchema = z.object({
  sessionId: z.string(),
  userId: z.string(),
  name: participant,
  expiresAt: z.number(),
  receivesPresence: z.boolean(),
  typingUntil: z.number(),
});
type ChatMessage = z.infer<typeof chatMessageSchema>;
type ChatContext = RoomContext<z.infer<typeof serverMessageSchema>>;
function participantName(email: string, env: ChatContext["env"]) {
  return email.trim().toLowerCase() === String(env.OWNER_EMAIL).toLowerCase() ? "Yan" : "MJ";
}

// Each tab has its own socket. Keep the longest active typing interval per person.
function broadcastPresence(room: ChatContext["room"], leavingId?: string) {
  const people = new Map<string, z.infer<typeof presenceSchema>>();
  const excluded: string[] = [];
  const now = Date.now();
  for (const connection of room.getConnections()) {
    const state = connectionStateSchema.safeParse(connection.state);
    if (connection.id === leavingId || !state.success || state.data.expiresAt <= now) {
      excluded.push(connection.id);
      continue;
    }
    // Older tabs can reconnect after a release but only understand chat messages.
    if (!state.data.receivesPresence) excluded.push(connection.id);
    const { name, userId, typingUntil } = state.data;
    const typingMs = Math.max(people.get(name)?.typingMs ?? 0, typingUntil - now);
    people.set(name, { name, userId, typingMs });
  }
  return room.broadcast({ type: "chat.presence", people: [...people.values()] }, excluded);
}

type ChefJob = {
  status: "pending" | "failed" | "done";
  attempt: number;
  leaseUntil: number;
  responseId: string;
};
const chefResponse = z.object({ response: z.string().trim().min(1).max(1600) });
async function closeExpiredConnections(context: ChatContext) {
  for (const connection of context.room.getConnections()) {
    const connected = connectionStateSchema.safeParse(connection.state);
    const current = connected.success
      ? await liveSession(connected.data.sessionId, connected.data.userId)
      : null;
    if (!current || !isAllowedEmail(current.email, context.env)) {
      connection.setState(null);
      connection.close(4001, "Session terminée");
    }
  }
}
async function summonChef(context: ChatContext, trigger: ChatMessage) {
  const key = `chef:${trigger.id}`;
  const claim = await context.storage.transaction(async (tx) => {
    const job = await tx.get<ChefJob>(key);
    if (job?.status === "done") return { kind: "done" as const, job };
    if (job?.status === "pending" && job.leaseUntil > Date.now())
      return { kind: "pending" as const, job };
    const next: ChefJob = {
      status: "pending",
      attempt: (job?.attempt ?? 0) + 1,
      leaseUntil: Date.now() + 90000,
      responseId: job?.responseId ?? crypto.randomUUID(),
    };
    await tx.put(key, next);
    return { kind: "claimed" as const, job: next };
  });
  if (claim.kind === "done") {
    await context.connection.send({
      type: "chat.chef-status",
      requestId: trigger.id,
      status: "done",
      message: "La réponse du chef est déjà sauvegardée.",
    });
    return;
  }
  if (claim.kind === "pending") {
    await context.connection.send({
      type: "chat.chef-status",
      requestId: trigger.id,
      status: "thinking",
      message: "Le chef fait déjà mijoter une réponse.",
    });
    return;
  }
  await closeExpiredConnections(context);
  await context.room.broadcast({
    type: "chat.chef-status",
    requestId: trigger.id,
    status: "thinking",
    message: "Et-IA-nne fait mijoter une idée…",
  });
  try {
    const limiter = context.env.CHEF_RATE_LIMITER;
    if (!limiter) throw new Error("unavailable");
    const limit = await limiter.limit({ key: `chef:${trigger.userId}` });
    if (!limit.success) throw new Error("rate-limit");
    const history = ((await context.storage.get<ChatMessage[]>("history")) ?? []).filter(
      (message) => message.sequence <= trigger.sequence,
    );
    const result = await ai.run(
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      { messages: chefMessages(history), max_tokens: 300, temperature: 0.65 },
      { gateway: { id: "mj-christmas", skipCache: true }, signal: AbortSignal.timeout(25000) },
    );
    const answer = chefResponse.parse(result).response;
    const reply = await context.storage.transaction(async (tx) => {
      const job = await tx.get<ChefJob>(key);
      if (!job || job.attempt !== claim.job.attempt || job.status !== "pending") return null;
      const saved = (await tx.get<ChatMessage[]>("history")) ?? [];
      const sequence = ((await tx.get<number>("sequence")) ?? 0) + 1;
      const message: ChatMessage = {
        id: job.responseId,
        userId: "chef-etienne-ai",
        name: "Et-IA-nne",
        text: answer,
        sequence,
        createdAt: new Date().toISOString(),
      };
      await tx.put({
        history: [...saved, message].slice(-500),
        sequence,
        [key]: { ...job, status: "done", leaseUntil: 0 },
      });
      return message;
    });
    if (!reply) return;
    await closeExpiredConnections(context);
    await context.room.broadcast({ type: "chat.message", message: reply });
    await queueActivity({
      channel: "chat",
      eventId: `chat:${reply.id}`,
      excludeUserId: reply.userId,
      body: "Et-IA-nne a répondu dans la jasette.",
    });
    await context.room.broadcast({
      type: "chat.chef-status",
      requestId: trigger.id,
      status: "done",
      message: "La réponse du chef est sauvegardée.",
    });
  } catch (error) {
    const changed = await context.storage.transaction(async (tx) => {
      const job = await tx.get<ChefJob>(key);
      if (!job || job.attempt !== claim.job.attempt || job.status !== "pending") return false;
      await tx.put(key, { ...job, status: "failed", leaseUntil: 0 });
      return true;
    });
    if (!changed) return;
    await closeExpiredConnections(context);
    await context.room.broadcast({
      type: "chat.chef-status",
      requestId: trigger.id,
      status: "error",
      message:
        error instanceof Error && error.message === "rate-limit"
          ? "Petite pause en cuisine! Attends une minute avant de réessayer."
          : "Le chef est momentanément indisponible. Vous pouvez continuer à discuter.",
    });
  }
}

async function liveSession(sessionId: string, userId: string) {
  return db
    .select({ email: userTable.email })
    .from(sessionTable)
    .innerJoin(userTable, eq(sessionTable.userId, userTable.id))
    .where(
      and(
        eq(sessionTable.id, sessionId),
        eq(sessionTable.userId, userId),
        gt(sessionTable.expiresAt, new Date()),
      ),
    )
    .get();
}

export default defineRoom({
  name: "mj-private-chat",
  messages: { client: clientMessageSchema, server: serverMessageSchema },
  onBeforeConnect(context) {
    if (!context.user)
      return new Response("Connecte-toi pour ouvrir la discussion.", { status: 401 });
    if (!isAllowedEmail(context.user.email, context.env))
      return new Response("Cette discussion est réservée à MJ et Yan.", { status: 403 });
  },
  async onConnect(context) {
    const session = getSession()?.session;
    if (!context.user || !session) {
      context.connection.close(4001, "Session terminée");
      return;
    }
    context.connection.setState({
      sessionId: session.id,
      userId: context.user.id,
      name: participantName(context.user.email, context.env),
      expiresAt: new Date(session.expiresAt).getTime(),
      receivesPresence: new URL(context.request.url).searchParams.has("presence"),
      typingUntil: 0,
    });
    await broadcastPresence(context.room);
    const history = (await context.storage.get<ChatMessage[]>("history")) ?? [];
    await context.connection.send({ type: "chat.history", messages: history.slice(-100) });
    // Offer explicit recovery after an interrupted model call; never summon on reconnect.
    for (const message of history
      .filter((message) => message.userId === context.user!.id && mentionsChef(message.text))
      .slice(-5)) {
      const job = await context.storage.get<ChefJob>(`chef:${message.id}`);
      if (job && job.status !== "done")
        await context.connection.send({
          type: "chat.chef-status",
          requestId: message.id,
          status: "error",
          message: "Une invitation au chef est restée sans réponse. Tu peux réessayer.",
        });
    }
  },
  onClose(context) {
    return broadcastPresence(context.room, context.connection.id);
  },
  async onMessage(context, event) {
    const state = connectionStateSchema.safeParse(context.connection.state);
    if (!state.success || !context.user) {
      context.connection.close(4001, "Session terminée");
      return;
    }
    const session = await liveSession(state.data.sessionId, state.data.userId);
    if (!session || !isAllowedEmail(session.email, context.env)) {
      context.connection.setState(null);
      context.connection.close(4001, "Session terminée");
      return;
    }
    if (event.type === "chat.typing") {
      context.connection.setState({
        ...state.data,
        typingUntil: event.active ? Date.now() + 4000 : 0,
      });
      await broadcastPresence(context.room);
      return;
    }
    const outcome = await context.storage.transaction(async (transaction) => {
      const history = (await transaction.get<ChatMessage[]>("history")) ?? [];
      const duplicate = history.find((message) => message.id === event.id);
      if (duplicate) return { message: duplicate, duplicate: true };
      const sequence = ((await transaction.get<number>("sequence")) ?? 0) + 1;
      const message: ChatMessage = {
        id: event.id,
        text: event.text,
        userId: state.data.userId,
        name: participantName(session.email, context.env),
        createdAt: new Date().toISOString(),
        sequence,
      };
      await transaction.put({ history: [...history, message].slice(-500), sequence });
      return { message, duplicate: false };
    });
    if (outcome.duplicate) {
      if (outcome.message.userId !== state.data.userId || outcome.message.text !== event.text) {
        await context.connection.send({
          type: "chat.error",
          message: "Cette référence de message existe déjà. Réessaie avec un nouveau message.",
        });
        return;
      }
      await context.connection.send({ type: "chat.message", message: outcome.message });
      if (mentionsChef(outcome.message.text)) await summonChef(context, outcome.message);
      return;
    }
    await closeExpiredConnections(context);
    await context.room.broadcast({ type: "chat.message", message: outcome.message });
    await queueActivity({
      channel: "chat",
      eventId: `chat:${outcome.message.id}`,
      excludeUserId: outcome.message.userId,
      body: "Un nouveau message t’attend dans la jasette.",
    });
    if (mentionsChef(outcome.message.text)) await summonChef(context, outcome.message);
  },
  actions: {
    async revokeSession(context, sessionId: string, code: number) {
      let closed = 0;
      for (const connection of context.room.getConnections()) {
        const state = connectionStateSchema.safeParse(connection.state);
        if (state.success && state.data.sessionId === sessionId) {
          connection.setState(null);
          connection.close(code, "Session terminée");
          closed++;
        }
      }
      if (closed) await broadcastPresence(context.room);
      return { closed };
    },
  },
});
