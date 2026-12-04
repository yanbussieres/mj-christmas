import { queueActivity } from "../server/push";
vi.mock("../server/push", () => ({ queueActivity: vi.fn().mockResolvedValue(undefined) }));
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import room, { clientMessageSchema } from "../routes/chat.ws";

const sessionLookup = vi.hoisted(() => ({ email: "mariejade.b@hotmail.com" as string | null }));
vi.mock("void/auth", () => ({ getSession: () => ({ session: { id: "session-mj" } }) }));
vi.mock("void/db", () => {
  const query = {
    from: () => query,
    innerJoin: () => query,
    where: () => query,
    get: async () => (sessionLookup.email ? { email: sessionLookup.email } : null),
  };
  return { db: { select: () => query }, and: vi.fn(), eq: vi.fn(), gt: vi.fn() };
});
vi.mock("@auth-schema", () => ({ sessionTable: {}, userTable: {} }));
const env = { OWNER_EMAIL: "yan.buss22@gmail.com", MJ_EMAIL: "mariejade.b@hotmail.com" };
const message = {
  type: "chat.message" as const,
  id: "69af7593-23ad-4c27-b235-8a39a85b10d2",
  text: "Joyeux Noël!",
};

function fixture() {
  const stored = new Map<string, unknown>();
  const transaction = {
    get: async (key: string) => stored.get(key),
    put: async (values: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(values)) stored.set(key, value);
    },
  };
  const storage = {
    ...transaction,
    transaction: async (fn: (tx: typeof transaction) => Promise<unknown>) => fn(transaction),
  };
  const connection = {
    state: { sessionId: "session-mj", userId: "mj" },
    close: vi.fn(),
    send: vi.fn(),
    setState: vi.fn(),
  };
  const broadcast = vi.fn();
  const context = {
    env,
    user: { id: "mj", email: env.MJ_EMAIL },
    connection,
    storage,
    room: { broadcast, getConnections: () => [connection] },
  };
  return {
    stored,
    connection,
    broadcast,
    context: context as unknown as Parameters<NonNullable<typeof room.onMessage>>[0],
  };
}

beforeEach(() => {
  vi.mocked(queueActivity).mockClear();
  sessionLookup.email = env.MJ_EMAIL;
});
describe("private chat", () => {
  it("rejects client-supplied identity and empty or oversized content", () => {
    expect(clientMessageSchema.safeParse({ ...message, name: "Yan" }).success).toBe(false);
    expect(clientMessageSchema.safeParse({ ...message, text: "  " }).success).toBe(false);
    expect(clientMessageSchema.safeParse({ ...message, text: "x".repeat(1001) }).success).toBe(
      false,
    );
  });
  it("denies a missing session or any third account", async () => {
    expect((await room.onBeforeConnect!({ user: null, env } as never))?.status).toBe(401);
    expect(
      (await room.onBeforeConnect!({ user: { email: "other@example.com" }, env } as never))?.status,
    ).toBe(403);
  });
  it("persists the authoritative sender before broadcasting and deduplicates resends", async () => {
    const state = fixture();
    await room.onMessage!(state.context, message);
    expect(state.stored.get("history")).toEqual([
      expect.objectContaining({
        id: message.id,
        text: message.text,
        userId: "mj",
        name: "MJ",
        sequence: 1,
      }),
    ]);
    expect(state.broadcast).toHaveBeenCalledTimes(1);
    await room.onMessage!(state.context, message);
    expect(state.broadcast).toHaveBeenCalledTimes(1);
    expect(queueActivity).toHaveBeenCalledTimes(1);
    expect(queueActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: "chat",
        excludeUserId: "mj",
        eventId: `chat:${message.id}`,
      }),
    );
    expect(state.connection.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: "chat.message" }),
    );
  });
  it("closes a revoked session before storing or broadcasting", async () => {
    const state = fixture();
    sessionLookup.email = null;
    await room.onMessage!(state.context, message);
    expect(state.connection.close).toHaveBeenCalledWith(4001, "Session terminée");
    expect(state.stored.size).toBe(0);
    expect(state.broadcast).not.toHaveBeenCalled();
    expect(queueActivity).not.toHaveBeenCalled();
  });
});
