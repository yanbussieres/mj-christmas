import { queueActivity } from "../server/push";
vi.mock("../server/push", () => ({ queueActivity: vi.fn().mockResolvedValue(undefined) }));
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { DraughtsPlayer } from "rapid-draughts";
import { newGame, snapshot } from "../server/checkers-game";
import type { CheckersEvent, SavedGame } from "../shared/checkers";

const session = vi.hoisted(() => ({ email: "mj@example.com", valid: true }));
vi.mock("void/auth", () => ({ getSession: () => ({ session: { id: "session-mj" } }) }));
vi.mock("void/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        innerJoin: () => ({
          where: () => ({
            get: async () => (session.valid ? { email: session.email } : undefined),
          }),
        }),
      }),
    }),
  },
  and: () => undefined,
  eq: () => undefined,
  gt: () => undefined,
}));
vi.mock("@auth-schema", () => ({
  sessionTable: { id: "id", userId: "userId", expiresAt: "expiresAt" },
  userTable: { id: "id", email: "email" },
}));
import room from "../routes/checkers.ws";

type Context = Parameters<NonNullable<typeof room.onMessage>>[0];
function fixture() {
  let saved = newGame();
  let failSave = false;
  const trace: string[] = [];
  const messages: CheckersEvent[] = [];
  const broadcasts: CheckersEvent[] = [];
  let queue = Promise.resolve();
  const transaction = async <T>(run: (tx: unknown) => Promise<T>) => {
    const previous = queue;
    let release!: () => void;
    queue = new Promise((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await run({
        get: async () => structuredClone(saved),
        put: async (key: string, value: SavedGame) => {
          trace.push("persist");
          if (failSave) throw new Error("Storage unavailable");
          if (key === "game") saved = structuredClone(value);
        },
      });
    } finally {
      release();
    }
  };
  const connection = {
    id: "connection-mj",
    state: { sessionId: "session-mj", userId: "user-mj" },
    send: async (event: CheckersEvent) => {
      messages.push(event);
    },
    close: vi.fn(),
    setState: vi.fn(),
  };
  const ctx = {
    id: "room",
    params: {},
    user: { id: "user-mj", email: "mj@example.com" },
    env: { OWNER_EMAIL: "yan@example.com", MJ_EMAIL: "mj@example.com" },
    request: new Request("https://example.com/checkers"),
    storage: { transaction },
    connection,
    room: {
      getConnections: () => [connection],
      broadcast: async (event: CheckersEvent) => {
        trace.push("broadcast");
        broadcasts.push(event);
      },
    },
  } as unknown as Context;
  return {
    ctx,
    close: connection.close,
    trace,
    messages,
    broadcasts,
    get saved() {
      return saved;
    },
    set failSave(value: boolean) {
      failSave = value;
    },
  };
}

describe("checkers room autosave", () => {
  beforeEach(() => vi.mocked(queueActivity).mockClear());
  it("persists before broadcasting, then a reconnect sync restores the move", async () => {
    session.valid = true;
    const f = fixture();
    const game = f.saved;
    const move = snapshot(game).moves[0];
    await room.onMessage!(f.ctx, { type: "checkers.move", gameId: game.id, revision: 0, move });
    expect(f.trace).toEqual(["persist", "broadcast"]);
    expect(f.saved.revision).toBe(1);
    await room.onMessage!(f.ctx, { type: "checkers.sync" });
    expect(f.messages.at(-1)).toEqual({ type: "checkers.state", game: snapshot(f.saved) });
    expect(snapshot(f.saved).player).toBe(DraughtsPlayer.LIGHT);
    expect(queueActivity).toHaveBeenCalledTimes(1);
    expect(queueActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: "checkers",
        recipientEmail: "yan@example.com",
        body: "C’est à toi de jouer aux dames.",
      }),
    );
  });
  it("does not announce a move when persistent storage fails", async () => {
    const f = fixture();
    f.failSave = true;
    const game = f.saved;
    await expect(
      room.onMessage!(f.ctx, {
        type: "checkers.move",
        gameId: game.id,
        revision: 0,
        move: snapshot(game).moves[0],
      }),
    ).rejects.toThrow("Storage unavailable");
    expect(f.broadcasts).toEqual([]);
    expect(f.saved.revision).toBe(0);
    expect(queueActivity).not.toHaveBeenCalled();
  });
  it("accepts only one of two concurrent commands from the same revision", async () => {
    const f = fixture();
    const game = f.saved;
    const event = {
      type: "checkers.move" as const,
      gameId: game.id,
      revision: 0,
      move: snapshot(game).moves[0],
    };
    await Promise.all([room.onMessage!(f.ctx, event), room.onMessage!(f.ctx, event)]);
    expect(f.saved.revision).toBe(1);
    expect(f.saved.history).toHaveLength(1);
    expect(f.broadcasts).toHaveLength(1);
    expect(queueActivity).toHaveBeenCalledTimes(1);
    expect(f.messages.some((event) => event.type === "checkers.error")).toBe(true);
  });
  it("rejects a revoked session before reading or writing the game", async () => {
    const f = fixture();
    session.valid = false;
    await room.onMessage!(f.ctx, { type: "checkers.sync" });
    expect(f.close).toHaveBeenCalledWith(4001, "Session terminée");
    expect(f.trace).toEqual([]);
    expect(f.messages).toEqual([]);
    session.valid = true;
  });
});
