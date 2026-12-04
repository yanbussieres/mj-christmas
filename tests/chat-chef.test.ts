vi.mock("../server/push", () => ({ queueActivity: vi.fn().mockResolvedValue(undefined) }));
import { describe, it, expect, vi, beforeEach } from "vite-plus/test";
const mocks = vi.hoisted(() => ({ sessionValid: true, email: "mj@example.com", run: vi.fn() }));
vi.mock("void/auth", () => ({ getSession: () => ({ session: { id: "session-mj" } }) }));
vi.mock("void/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        innerJoin: () => ({
          where: () => ({
            get: async () => (mocks.sessionValid ? { email: mocks.email } : undefined),
          }),
        }),
      }),
    }),
  },
  and: () => undefined,
  eq: () => undefined,
  gt: () => undefined,
}));
vi.mock("void/ai", () => ({ ai: { run: mocks.run } }));
vi.mock("@auth-schema", () => ({
  sessionTable: { id: "id", userId: "userId", expiresAt: "expiresAt" },
  userTable: { id: "id", email: "email" },
}));
import room, { clientMessageSchema } from "../routes/chat.ws";
type Context = Parameters<NonNullable<typeof room.onMessage>>[0];
type Event = Parameters<Context["connection"]["send"]>[0];
function fixture() {
  const saved = new Map<string, unknown>();
  const broadcasts: Event[] = [];
  const sent: Event[] = [];
  const trace: string[] = [];
  let queue = Promise.resolve();
  const store = {
    get: async <T>(key: string) => structuredClone(saved.get(key)) as T,
    put: async (key: string | Record<string, unknown>, value?: unknown) => {
      if (typeof key === "string") saved.set(key, structuredClone(value));
      else Object.entries(key).forEach(([k, v]) => saved.set(k, structuredClone(v)));
      trace.push("persist");
    },
  };
  const transaction = async <T>(fn: (tx: typeof store) => Promise<T>) => {
    const previous = queue;
    let release!: () => void;
    queue = new Promise((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await fn(store);
    } finally {
      release();
    }
  };
  const connection = {
    id: "conn",
    state: { sessionId: "session-mj", userId: "mj" },
    send: async (event: Event) => {
      sent.push(event);
    },
    close: vi.fn(),
    setState: vi.fn(),
  };
  const limiter = { limit: vi.fn(async () => ({ success: true })) };
  const context = {
    id: "room",
    params: {},
    user: { id: "mj", email: "mj@example.com" },
    env: { OWNER_EMAIL: "yan@example.com", MJ_EMAIL: "mj@example.com", CHEF_RATE_LIMITER: limiter },
    request: new Request("https://example.com/chat"),
    connection,
    storage: { ...store, transaction },
    room: {
      getConnections: () => [connection],
      broadcast: async (event: Event) => {
        trace.push(
          event.type === "chat.message" && event.message.userId === "chef-etienne-ai"
            ? "ai-broadcast"
            : "broadcast",
        );
        broadcasts.push(event);
      },
    },
  } as unknown as Context;
  return { context, saved, broadcasts, sent, trace, limiter, close: connection.close };
}
const message = (text = "@etienne une idée de souper?") => ({
  type: "chat.message" as const,
  id: crypto.randomUUID(),
  text,
});
beforeEach(() => {
  mocks.sessionValid = true;
  mocks.run.mockReset();
  mocks.run.mockResolvedValue({
    response: "Une soupe chaude et du bon pain, ça ferait une belle tablée!",
  });
});
describe("shared chef room", () => {
  it("does not call the AI for normal human conversation", async () => {
    const f = fixture();
    await room.onMessage!(f.context, message("Allô MJ!"));
    expect(mocks.run).not.toHaveBeenCalled();
    expect(f.broadcasts.filter((event) => event.type === "chat.message")).toHaveLength(1);
  });
  it("saves one server-owned AI reply and deduplicates repeated delivery", async () => {
    const f = fixture();
    const event = message();
    await room.onMessage!(f.context, event);
    await room.onMessage!(f.context, event);
    expect(mocks.run).toHaveBeenCalledTimes(1);
    const replies = f.broadcasts.filter(
      (event) => event.type === "chat.message" && event.message.userId === "chef-etienne-ai",
    );
    expect(replies).toHaveLength(1);
    expect(f.saved.get("history")).toHaveLength(2);
    const index = f.trace.indexOf("ai-broadcast");
    expect(f.trace.slice(0, index)).toContain("persist");
    expect(mocks.run.mock.calls[0][2]).toMatchObject({
      gateway: { id: "mj-christmas", skipCache: true },
    });
    expect(mocks.run.mock.calls[0][2].signal).toBeInstanceOf(AbortSignal);
  });
  it("claims concurrent identical triggers once", async () => {
    const f = fixture();
    const event = message();
    let resolve!: (value: { response: string }) => void;
    mocks.run.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const first = room.onMessage!(f.context, event);
    await vi.waitFor(() => expect(mocks.run).toHaveBeenCalledTimes(1));
    await room.onMessage!(f.context, event);
    expect(mocks.run).toHaveBeenCalledTimes(1);
    resolve({ response: "Une bonne soupe!" });
    await first;
  });
  it("allows explicit retry after failure without duplicating the human message", async () => {
    const f = fixture();
    const event = message();
    mocks.run.mockRejectedValueOnce(new Error("offline"));
    await room.onMessage!(f.context, event);
    expect(f.saved.get("history")).toHaveLength(1);
    await room.onMessage!(f.context, event);
    expect(mocks.run).toHaveBeenCalledTimes(2);
    expect(f.saved.get("history")).toHaveLength(2);
  });
  it("applies the per-user budget before invoking the model", async () => {
    const f = fixture();
    f.limiter.limit.mockResolvedValue({ success: false });
    await room.onMessage!(f.context, message());
    expect(mocks.run).not.toHaveBeenCalled();
    expect(
      f.broadcasts.some((event) => event.type === "chat.chef-status" && event.status === "error"),
    ).toBe(true);
  });
  it("rejects unauthenticated access and client-supplied AI identities", async () => {
    const f = fixture();
    mocks.sessionValid = false;
    await room.onMessage!(f.context, message());
    expect(mocks.run).not.toHaveBeenCalled();
    expect(f.close).toHaveBeenCalledWith(4001, "Session terminée");
    expect(
      clientMessageSchema.safeParse({ ...message(), userId: "chef-etienne-ai", name: "Étienne" })
        .success,
    ).toBe(false);
  });
});
