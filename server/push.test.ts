import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createECDH, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { generateVAPIDKeys } from "web-push";
import {
  deliverPush,
  queueActivity,
  pushSubscriptionSchema,
  trustedPushEndpoint,
  type PushJob,
} from "./push";

const state = vi.hoisted(() => ({
  rows: [] as unknown[],
  deleted: vi.fn(),
  updated: vi.fn(),
  send: vi.fn(),
}));
const config = vi.hoisted(() => ({
  OWNER_EMAIL: "yan@example.com",
  MJ_EMAIL: "mj@example.com",
  VAPID_PUBLIC_KEY: "",
  VAPID_PRIVATE_KEY: "",
}));
vi.mock("void/env", () => ({ env: config }));
vi.mock("void/queues", () => ({ queues: { "mj-christmas-push": { send: state.send } } }));
vi.mock("@auth-schema", () => ({ sessionTable: {}, userTable: {} }));
vi.mock("void/db", () => ({
  db: {
    select: () => {
      const q = { from: () => q, innerJoin: () => q, where: async () => state.rows };
      return q;
    },
    delete: () => ({ where: state.deleted }),
    update: () => ({ set: state.updated.mockReturnValue({ where: vi.fn() }) }),
  },
}));
const client = createECDH("prime256v1");
client.generateKeys();
const auth = randomBytes(16);
const subscription = {
  endpoint: "https://fcm.googleapis.com/fcm/send/test",
  keys: { p256dh: client.getPublicKey().toString("base64url"), auth: auth.toString("base64url") },
};
const job = (): PushJob => ({
  subscriptionId: "device",
  userId: "mj",
  sessionId: "session",
  eventId: "chat:1",
  channel: "chat",
  body: "Un nouveau message t’attend.",
  createdAt: Date.now(),
});
const entry = () => ({
  id: "device",
  userId: "mj",
  sessionId: "session",
  subscription,
  lastEvent: null,
});
beforeEach(() => {
  vi.clearAllMocks();
  const keys = generateVAPIDKeys();
  config.VAPID_PUBLIC_KEY = keys.publicKey;
  config.VAPID_PRIVATE_KEY = keys.privateKey;
  state.rows = [{ entry: entry(), email: "mj@example.com" }];
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 201 })));
});
describe("Web Push delivery", () => {
  it("accepts real browser keys and rejects arbitrary/internal destinations", () => {
    expect(pushSubscriptionSchema.safeParse(subscription).success).toBe(true);
    for (const endpoint of [
      "http://fcm.googleapis.com/a",
      "https://localhost/a",
      "https://fcm.googleapis.com.evil.test/a",
      "https://x@web.push.apple.com/a",
      "https://web.push.apple.com:8443/a",
    ])
      expect(trustedPushEndpoint(endpoint)).toBe(false);
    expect(
      pushSubscriptionSchema.safeParse({ ...subscription, keys: { p256dh: "bad", auth: "bad" } })
        .success,
    ).toBe(false);
  });
  it("uses vendor VAPID and encrypts a payload the subscribed device can decrypt", async () => {
    await deliverPush(job());
    const [url, request] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe(subscription.endpoint);
    expect(request!.redirect).toBe("error");
    expect(new Headers(request!.headers).get("Authorization")).toContain("vapid");
    const require = createRequire(import.meta.url);
    const ece = require(require.resolve("http_ece", { paths: [require.resolve("web-push")] }));
    const plaintext = ece.decrypt(Buffer.from(request!.body as Uint8Array), {
      version: "aes128gcm",
      privateKey: client,
      authSecret: auth,
    });
    expect(JSON.parse(plaintext.toString())).toMatchObject({
      channel: "chat",
      body: job().body,
      eventId: "chat:1",
    });
    expect(state.updated).toHaveBeenCalledWith({ lastEvent: "chat:1" });
  });
  it("drops expired jobs, revoked sessions, switched users and delivered duplicates", async () => {
    await deliverPush({ ...job(), createdAt: Date.now() - 301_000 });
    await deliverPush({ ...job(), sessionId: "revoked" });
    await deliverPush({ ...job(), userId: "yan" });
    state.rows = [{ entry: { ...entry(), lastEvent: "chat:1" }, email: "mj@example.com" }];
    await deliverPush(job());
    state.rows = [];
    await deliverPush(job());
    expect(fetch).not.toHaveBeenCalled();
  });
  it("removes dead subscriptions and retries temporary provider failures", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 410 }));
    await deliverPush(job());
    expect(state.deleted).toHaveBeenCalledOnce();
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(deliverPush(job())).rejects.toThrow("503");
    expect(state.updated).not.toHaveBeenCalled();
  });
  it("only queues matching recipients, never the message author or an unapproved account", async () => {
    state.rows = [
      { entry: entry(), email: "mj@example.com" },
      { entry: { ...entry(), id: "yan-device", userId: "yan" }, email: "yan@example.com" },
      { entry: { ...entry(), id: "other", userId: "other" }, email: "other@example.com" },
    ];
    await queueActivity({
      eventId: "chat:2",
      channel: "chat",
      body: "Nouveau message",
      excludeUserId: "yan",
    });
    expect(state.send).toHaveBeenCalledTimes(1);
    expect(state.send).toHaveBeenLastCalledWith(expect.objectContaining({ userId: "mj" }));
    state.send.mockClear();
    await queueActivity({
      eventId: "game:2",
      channel: "checkers",
      body: "À toi!",
      recipientEmail: "YAN@example.com",
    });
    expect(state.send).toHaveBeenCalledTimes(1);
    expect(state.send).toHaveBeenLastCalledWith(expect.objectContaining({ userId: "yan" }));
  });
});
