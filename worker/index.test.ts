import { sendEmail } from "void/email";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import app from "./index";

const auth = vi.hoisted(() => ({
  user: { id: "mj-account", email: "mariejade.b@hotmail.com", name: "MJ" } as {
    id: string;
    email: string;
    name: string;
  } | null,
}));
vi.mock("void/auth", () => ({ getUser: () => auth.user }));
vi.mock("@auth-schema", () => ({ sessionTable: {}, userTable: {} }));
const existingRequest = vi.hoisted(() => vi.fn());
vi.mock("void/db", () => ({
  db: { select: () => ({ from: () => ({ where: () => ({ get: existingRequest }) }) }) },
}));
vi.mock("void/email", () => ({ sendEmail: vi.fn() }));
vi.mock("void/env", () => ({
  env: { OWNER_EMAIL: "yan.buss22@gmail.com", MJ_EMAIL: "mariejade.b@hotmail.com" },
}));
beforeEach(() => {
  auth.user = { id: "mj-account", email: "mariejade.b@hotmail.com", name: "MJ" };
});

const requestId = "69af7593-23ad-4c27-b235-8a39a85b10d2";

describe("restaurant requests", () => {
  it("rejects a past time for a new request but can still confirm a previous send", async () => {
    const data = { requestId, name: "MJ", date: "2026-12-02", time: "18:30", message: "" };
    const body = JSON.stringify(data);
    const submit = () =>
      app.request("/api/restaurant-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-02T23:31:00Z"));
      existingRequest.mockResolvedValueOnce(undefined);
      const rejected = await submit();
      expect(rejected.status).toBe(400);
      expect(await rejected.json()).toMatchObject({ error: expect.stringContaining("Québec") });
      existingRequest.mockResolvedValueOnce({ payload: body, status: "sent" });
      const confirmed = await submit();
      expect(confirmed.status).toBe(200);
      expect(await confirmed.json()).toMatchObject({ status: "sent", requestId });
      expect(sendEmail).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
  it("rejects foreign origins and oversized requests before sending", async () => {
    const foreign = await app.request("https://camping.christmas/api/restaurant-request", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://example.com" },
      body: "{}",
    });
    expect(foreign.status).toBe(403);
    const oversized = await app.request("https://camping.christmas/api/restaurant-request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "x".repeat(9000) }),
    });
    expect(oversized.status).toBe(413);
  });
});

describe("account access", () => {
  it("rejects sessions outside the two-account allowlist", async () => {
    auth.user = { id: "other", email: "other@example.com", name: "Other" };
    expect((await app.request("https://camping.christmas/api/sudoku/easy")).status).toBe(403);
  });
});

const fatherVoice = vi.hoisted(() => vi.fn());
vi.mock("../server/boomer-voice", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/boomer-voice")>()),
  generateFatherVoice: fatherVoice,
}));
describe("father voice endpoint", () => {
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Ma grande, ferme la porte, on chauffe pas le quartier!" }),
  };
  it("requires an allowed account and validates text and origin", async () => {
    auth.user = null;
    expect((await app.request("/api/boomer-voice", init)).status).toBe(401);
    auth.user = { id: "other", email: "other@example.com", name: "Other" };
    expect((await app.request("/api/boomer-voice", init)).status).toBe(403);
    auth.user = { id: "mj-account", email: "mariejade.b@hotmail.com", name: "MJ" };
    expect(
      (
        await app.request("/api/boomer-voice", {
          ...init,
          body: JSON.stringify({ text: "x".repeat(401) }),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await app.request("https://camping.christmas/api/boomer-voice", {
          ...init,
          headers: { ...init.headers, Origin: "https://other.example" },
        })
      ).status,
    ).toBe(403);
    expect(fatherVoice).not.toHaveBeenCalled();
  });
});
