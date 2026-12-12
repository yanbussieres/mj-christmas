import { sendEmail } from "void/email";
import { preservesClues } from "../shared/sudoku";
import { restaurantTimeError, restaurantWindow } from "../shared/restaurant";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import app, { checkProgress, restaurantEmail, restaurantSchema, valuesSchema } from "./index";

const auth = vi.hoisted(() => ({
  user: { id: "mj-account", email: "mariejade.b@hotmail.com", name: "MJ" } as {
    id: string;
    email: string;
    name: string;
  } | null,
}));
vi.mock("void/auth", () => ({ getUser: () => auth.user }));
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
  it("uses Québec wall time, including summer time and the change of date", () => {
    const now = new Date("2026-12-03T02:00:59Z");
    expect(restaurantWindow(now)).toEqual({
      today: "2026-12-02",
      latest: "2028-12-02",
      time: "21:00",
    });
    expect(restaurantTimeError("2026-12-02", "20:59", now)).toBeTruthy();
    expect(restaurantTimeError("2026-12-02", "21:00", now)).toBeTruthy();
    expect(restaurantTimeError("2026-12-02", "21:01", now)).toBe("");
    expect(restaurantTimeError("2026-12-03", "00:00", now)).toBe("");
    expect(restaurantWindow(new Date("2026-07-01T04:00:00Z")).time).toBe("00:00");
  });
  it("enforces the inclusive two-year range even from leap day", () => {
    const now = new Date("2026-12-02T16:00:00Z");
    expect(restaurantTimeError("2026-12-01", "18:30", now)).toBeTruthy();
    expect(restaurantTimeError("2028-12-03", "18:30", now)).toBeTruthy();
    expect(restaurantTimeError("2028-12-02", "18:30", now)).toBe("");
    expect(restaurantTimeError("2028-02-29", "18:30", now)).toBe("");
    expect(restaurantWindow(new Date("2028-02-29T12:00:00Z")).latest).toBe("2030-02-28");
  });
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
  it("validates times and does not allow client-specified recipients", () => {
    const data = { requestId, name: "MJ", date: "2027-01-15", time: "18:30", message: "" };
    expect(restaurantSchema.safeParse(data).success).toBe(true);
    expect(restaurantSchema.safeParse({ ...data, date: "2027-02-29" }).success).toBe(false);
    expect(restaurantSchema.safeParse({ ...data, time: "25:00" }).success).toBe(false);
    expect(restaurantSchema.safeParse({ ...data, to: "someone@example.com" }).success).toBe(false);
  });
  it("explicitly describes a request without claiming a confirmed booking", () => {
    const email = restaurantEmail({
      requestId,
      name: "MJ",
      date: "2027-01-15",
      time: "18:30",
      message: "À deux",
    });
    expect(email.text).toContain("pas une réservation confirmée");
    expect(email.text).toContain("aucun paiement n’est demandé à MJ");
    expect(email.text).toContain("18:30 (heure de Québec)");
    expect(email.text).toContain("À deux");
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

describe("sudoku progress", () => {
  it("rejects wrong lengths and characters outside the grid alphabet", () => {
    expect(valuesSchema.safeParse("-".repeat(81)).success).toBe(true);
    expect(valuesSchema.safeParse("0".repeat(81)).success).toBe(false);
    expect(valuesSchema.safeParse("-".repeat(80)).success).toBe(false);
  });
  it("does not allow given clues to be erased or modified", () => {
    const puzzle = `1${"-".repeat(79)}9`;
    expect(preservesClues(puzzle, `12${"-".repeat(78)}9`)).toBe(true);
    expect(preservesClues(puzzle, "-".repeat(81))).toBe(false);
    expect(preservesClues(puzzle, `2${"-".repeat(79)}9`)).toBe(false);
  });
  it("reports blank and incorrect cells separately", () => {
    const solution = "123456789".repeat(9);
    const values = `2-${solution.slice(2)}`;
    expect(checkProgress(solution, values)).toEqual({
      incorrect: [0],
      remaining: 1,
      complete: false,
    });
    expect(checkProgress(solution, solution)).toEqual({
      incorrect: [],
      remaining: 0,
      complete: true,
    });
  });
  it("requires a signed-in allowed account even when a browser identifier is supplied", async () => {
    auth.user = null;
    const get = await app.request("https://camping.christmas/api/sudoku/easy");
    expect(get.status).toBe(401);
    const check = await app.request("https://camping.christmas/api/sudoku/easy/check", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Visitor-Id": "invalid" },
      body: "{}",
    });
    expect(check.status).toBe(401);
  });
});

describe("account access", () => {
  it("rejects sessions outside the two-account allowlist", async () => {
    auth.user = { id: "other", email: "other@example.com", name: "Other" };
    expect((await app.request("https://camping.christmas/api/sudoku/easy")).status).toBe(403);
  });
});

const boomer = vi.hoisted(() => vi.fn());
vi.mock("../server/boomer-advice", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/boomer-advice")>()),
  generateBoomerAdvice: boomer,
}));
describe("boomer advice endpoint", () => {
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ previous: [], turn: 0 }),
  };
  it("requires login and validates input before calling AI", async () => {
    auth.user = null;
    expect((await app.request("/api/boomer-advice", init)).status).toBe(401);
    auth.user = { id: "mj-account", email: "mariejade.b@hotmail.com", name: "MJ" };
    expect((await app.request("/api/boomer-advice", { ...init, body: '{"turn":-1}' })).status).toBe(
      400,
    );
  });
  it("returns advice and applies a dedicated per-person rate limit", async () => {
    const limit = vi
      .fn()
      .mockResolvedValueOnce({ success: true })
      .mockResolvedValueOnce({ success: false });
    boomer.mockResolvedValueOnce("Ben là, le thermostat c’est pas un accélérateur!");
    const bindings = { BOOMER_RATE_LIMITER: { limit } };
    const result = await app.request("/api/boomer-advice", init, bindings);
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({
      text: "Ben là, le thermostat c’est pas un accélérateur!",
    });
    expect(limit).toHaveBeenCalledWith({ key: "boomer:mj-account" });
    expect((await app.request("/api/boomer-advice", init, bindings)).status).toBe(429);
  });
  it("reports a provider failure without inventing advice", async () => {
    boomer.mockRejectedValueOnce(new Error("unavailable"));
    const response = await app.request("/api/boomer-advice", init, {
      BOOMER_RATE_LIMITER: { limit: async () => ({ success: true }) },
    });
    expect(response.status).toBe(503);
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
  it("returns audio privately and limits new synthesis per person", async () => {
    fatherVoice.mockResolvedValueOnce(Uint8Array.from([82, 73, 70, 70]));
    const limit = vi
      .fn()
      .mockResolvedValueOnce({ success: true })
      .mockResolvedValueOnce({ success: false });
    const bindings = { BOOMER_RATE_LIMITER: { limit } };
    const response = await app.request("/api/boomer-voice", init, bindings);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("audio/wav");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(Uint8Array.from([82, 73, 70, 70]));
    expect(limit).toHaveBeenCalledWith({ key: "boomer-voice:mj-account" });
    expect((await app.request("/api/boomer-voice", init, bindings)).status).toBe(429);
  });
  it("returns a recoverable error if synthesis fails", async () => {
    fatherVoice.mockRejectedValueOnce(new Error("provider unavailable"));
    const response = await app.request("/api/boomer-voice", init, {
      BOOMER_RATE_LIMITER: { limit: async () => ({ success: true }) },
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: "La voix prend une petite pause. Touche Réécouter pour réessayer.",
    });
  });
});
