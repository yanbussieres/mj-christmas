import { queueActivity } from "../server/push";
import { checkersActivity } from "../src/activity-state";
import { getSession } from "void/auth";
import { db, and, eq, gt } from "void/db";
import { defineRoom } from "void/ws";
import { z } from "zod";
import { DraughtsPlayer } from "rapid-draughts";
import { isAllowedEmail } from "../server/auth-policy";
import { applyCommand, newGame, snapshot } from "../server/checkers-game";
import { checkersClientSchema, checkersServerSchema, type SavedGame } from "../shared/checkers";

const connectionSchema = z.object({ sessionId: z.string(), userId: z.string() });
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
  name: "mj-yan-checkers",
  messages: { client: checkersClientSchema, server: checkersServerSchema },
  onBeforeConnect(ctx) {
    if (!ctx.user) return new Response("Connecte-toi pour jouer.", { status: 401 });
    if (!isAllowedEmail(ctx.user.email, ctx.env))
      return new Response("Cette partie est réservée à MJ et Yan.", { status: 403 });
  },
  async onConnect(ctx) {
    const session = getSession()?.session;
    if (!session || !ctx.user) {
      ctx.connection.close(4001, "Session terminée");
      return;
    }
    ctx.connection.setState({ sessionId: session.id, userId: ctx.user.id });
    const game = await ctx.storage.transaction(async (tx) => {
      const saved = await tx.get<SavedGame>("game");
      if (saved) return saved;
      const created = newGame();
      await tx.put("game", created);
      return created;
    });
    const player =
      ctx.user.email.toLowerCase() === String(ctx.env.OWNER_EMAIL).toLowerCase()
        ? DraughtsPlayer.LIGHT
        : DraughtsPlayer.DARK;
    await ctx.connection.send({ type: "checkers.welcome", player });
    await ctx.connection.send({ type: "checkers.state", game: snapshot(game) });
  },
  async onMessage(ctx, event) {
    const state = connectionSchema.safeParse(ctx.connection.state);
    const session = state.success
      ? await liveSession(state.data.sessionId, state.data.userId)
      : null;
    if (!session || !isAllowedEmail(session.email, ctx.env)) {
      ctx.connection.close(4001, "Session terminée");
      return;
    }
    const actor =
      session.email.toLowerCase() === String(ctx.env.OWNER_EMAIL).toLowerCase()
        ? DraughtsPlayer.LIGHT
        : DraughtsPlayer.DARK;
    const result = await ctx.storage.transaction(async (tx) => {
      const current = (await tx.get<SavedGame>("game")) ?? newGame();
      if (event.type === "checkers.sync") return { game: current, error: null };
      let next: SavedGame;
      try {
        next = applyCommand(current, actor, event);
      } catch (error) {
        return {
          game: current,
          error: error instanceof Error ? error.message : "Ce coup n’a pas pu être joué.",
        };
      }
      // Archive finished rounds; save every accepted move atomically before broadcast.
      if (next.id !== current.id) await tx.put(`archive:${current.id}`, current);
      await tx.put("game", next);
      return {
        game: next,
        error: null,
        changed: next.id !== current.id || next.revision !== current.revision,
      };
    });
    if (result.error) await ctx.connection.send({ type: "checkers.error", message: result.error });
    if (result.error || event.type === "checkers.sync") {
      await ctx.connection.send({ type: "checkers.state", game: snapshot(result.game) });
      return;
    }
    for (const connection of ctx.room.getConnections()) {
      const connected = connectionSchema.safeParse(connection.state);
      const current = connected.success
        ? await liveSession(connected.data.sessionId, connected.data.userId)
        : null;
      if (!current || !isAllowedEmail(current.email, ctx.env))
        connection.close(4001, "Session terminée");
    }
    await ctx.room.broadcast({ type: "checkers.state", game: snapshot(result.game) });
    const recipient = actor === DraughtsPlayer.DARK ? DraughtsPlayer.LIGHT : DraughtsPlayer.DARK;
    const activity = checkersActivity(snapshot(result.game), recipient);
    if (result.changed && activity)
      await queueActivity({
        channel: "checkers",
        eventId: `checkers:${result.game.id}:${result.game.revision}`,
        recipientEmail: String(
          recipient === DraughtsPlayer.LIGHT ? ctx.env.OWNER_EMAIL : ctx.env.MJ_EMAIL,
        ),
        body: activity.text,
      });
  },
  actions: {
    revokeSession(ctx, sessionId: string, code: number) {
      let closed = 0;
      for (const connection of ctx.room.getConnections()) {
        const state = connectionSchema.safeParse(connection.state);
        if (state.success && state.data.sessionId === sessionId) {
          connection.close(code, "Session terminée");
          closed++;
        }
      }
      return { closed };
    },
  },
});
