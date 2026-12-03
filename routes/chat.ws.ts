import { getSession } from "void/auth";
import { db, and, eq, gt } from "void/db";
import { defineRoom } from "void/ws";
import { z } from "zod";
import { isAllowedEmail } from "../server/auth-policy";

export const chatMessageSchema = z.object({
  id: z.uuid(),
  text: z.string().min(1).max(1000),
  userId: z.string().min(1),
  name: z.enum(["MJ", "Yan"]),
  createdAt: z.iso.datetime(),
  sequence: z.number().int().positive(),
});
export const clientMessageSchema = z
  .object({
    type: z.literal("chat.message"),
    id: z.uuid(),
    text: z.string().trim().min(1).max(1000),
  })
  .strict();
const serverMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("chat.history"), messages: z.array(chatMessageSchema).max(100) }),
  z.object({ type: z.literal("chat.message"), message: chatMessageSchema }),
  z.object({ type: z.literal("chat.error"), message: z.string() }),
]);
const connectionStateSchema = z.object({ sessionId: z.string(), userId: z.string() });
type ChatMessage = z.infer<typeof chatMessageSchema>;

async function liveSession(sessionId: string, userId: string) {
  const { sessionTable, userTable } = await import("@auth-schema");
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
    context.connection.setState({ sessionId: session.id, userId: context.user.id });
    const history = (await context.storage.get<ChatMessage[]>("history")) ?? [];
    await context.connection.send({ type: "chat.history", messages: history.slice(-100) });
  },
  async onMessage(context, event) {
    const state = connectionStateSchema.safeParse(context.connection.state);
    if (!state.success || !context.user) {
      context.connection.close(4001, "Session terminée");
      return;
    }
    const session = await liveSession(state.data.sessionId, state.data.userId);
    if (!session || !isAllowedEmail(session.email, context.env)) {
      context.connection.close(4001, "Session terminée");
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
        name:
          session.email.toLowerCase() === String(context.env.OWNER_EMAIL).toLowerCase()
            ? "Yan"
            : "MJ",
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
      return;
    }
    // Session revocation hooks close sockets immediately. Rechecking the small
    // private room also prevents a stale socket receiving new messages if a
    // prior disconnect action failed or its session expired during hibernation.
    for (const connection of context.room.getConnections()) {
      const connected = connectionStateSchema.safeParse(connection.state);
      const current = connected.success
        ? await liveSession(connected.data.sessionId, connected.data.userId)
        : null;
      if (!current || !isAllowedEmail(current.email, context.env))
        connection.close(4001, "Session terminée");
    }
    await context.room.broadcast({ type: "chat.message", message: outcome.message });
  },
  actions: {
    revokeSession(context, sessionId: string, code: number) {
      let closed = 0;
      for (const connection of context.room.getConnections()) {
        const state = connectionStateSchema.safeParse(connection.state);
        if (state.success && state.data.sessionId === sessionId) {
          connection.close(code, "Session terminée");
          closed++;
        }
      }
      return { closed };
    },
  },
});
