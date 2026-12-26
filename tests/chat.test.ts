import { queueActivity } from "../server/push";
vi.mock("../server/push", () => ({ queueActivity: vi.fn().mockResolvedValue(undefined) }));
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import room, { clientMessageSchema } from "../routes/chat.ws";

const sessionLookup = vi.hoisted(() => ({ email: "mariejade.b@hotmail.com" as string | null }));
vi.mock("void/auth", () => ({
  getSession: () => ({ session: { id: "session-mj", expiresAt: new Date(Date.now() + 60000) } }),
}));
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
    id: "mj-tab",
    state: {
      sessionId: "session-mj",
      userId: "mj",
      name: "MJ",
      receivesPresence: true,
      expiresAt: Date.now() + 60000,
      typingUntil: 0,
    } as unknown,
    close: vi.fn(),
    send: vi.fn(),
    setState(state: unknown) {
      this.state = state;
    },
  };
  const connections = [connection];
  const broadcast = vi.fn();
  const context = {
    env,
    request: new Request("https://example.org/chat?presence"),
    user: { id: "mj", email: env.MJ_EMAIL },
    connection,
    storage,
    room: { broadcast, getConnections: () => connections },
  };
  return {
    stored,
    connection,
    connections,
    broadcast,
    context: context as unknown as Parameters<NonNullable<typeof room.onMessage>>[0],
  };
}

beforeEach(() => {
  vi.mocked(queueActivity).mockClear();
  sessionLookup.email = env.MJ_EMAIL;
});
describe("private chat", () => {
  it("reports each person once until their last tab closes and excludes expired sessions", async () => {
    const { context, connections, connection, broadcast } = fixture();
    const yan = fixture().connection;
    yan.id = "yan-tab";
    const yanContext = {
      ...context,
      connection: yan,
      user: { ...context.user!, id: "yan", email: env.OWNER_EMAIL },
    };
    connections.push(yan);
    await room.onConnect!(yanContext);
    const second = { ...connection, id: "second" };
    connections.push(second);
    await room.onClose!(context);
    expect(broadcast).toHaveBeenLastCalledWith(
      {
        type: "chat.presence",
        people: [
          { name: "Yan", userId: "yan", typingMs: 0 },
          { name: "MJ", userId: "mj", typingMs: 0 },
        ],
      },
      ["mj-tab"],
    );
    connections.shift();
    await room.onClose!({ ...context, connection: second });
    expect(broadcast).toHaveBeenLastCalledWith(
      {
        type: "chat.presence",
        people: [{ name: "Yan", userId: "yan", typingMs: 0 }],
      },
      ["second"],
    );
    second.setState({
      sessionId: "expired",
      userId: "mj",
      name: "MJ",
      expiresAt: 0,
      receivesPresence: true,
      typingUntil: 0,
    });
    await room.onClose!(yanContext);
    expect(broadcast).toHaveBeenLastCalledWith({ type: "chat.presence", people: [] }, [
      "yan-tab",
      "second",
    ]);
  });
  it("keeps typing private to the room, temporary and out of history and notifications", async () => {
    const { context, stored, broadcast } = fixture();
    const typing = { type: "chat.typing" as const, active: true };
    expect(clientMessageSchema.safeParse({ ...typing, text: "draft" }).success).toBe(false);
    expect(clientMessageSchema.safeParse({ ...typing, name: "Yan" }).success).toBe(false);
    await room.onMessage!(context, typing);
    const person = broadcast.mock.calls[0][0].people[0];
    expect(person.name).toBe("MJ");
    expect(person.typingMs).toBeGreaterThan(0);
    expect(person.typingMs).toBeLessThanOrEqual(4000);
    await room.onMessage!(context, { ...typing, active: false });
    expect(broadcast.mock.calls[1][0].people[0].typingMs).toBe(0);
    expect(stored.size).toBe(0);
    expect(queueActivity).not.toHaveBeenCalled();
  });
  it("removes every tab of a revoked session immediately", async () => {
    const { context, connections, connection, broadcast } = fixture();
    connections.push({ ...connection, id: "other-tab" });
    expect(await room.actions!.revokeSession(context, "session-mj", 4001)).toEqual({ closed: 2 });
    expect(broadcast).toHaveBeenCalledWith({ type: "chat.presence", people: [] }, [
      "mj-tab",
      "other-tab",
    ]);
  });
  it("denies a missing session or any third account", async () => {
    expect((await room.onBeforeConnect!({ user: null, env } as never))?.status).toBe(401);
    expect(
      (await room.onBeforeConnect!({ user: { email: "other@example.com" }, env } as never))?.status,
    ).toBe(403);
  });
  it("persists the authoritative sender before broadcasting and deduplicates resends", async () => {
    const state = fixture();
    expect(clientMessageSchema.safeParse({ ...message, name: "Yan" }).success).toBe(false);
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
