import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import app, {
  checkProgress,
  preservesClues,
  quebecDate,
  restaurantDateAllowed,
  restaurantEmail,
  restaurantSchema,
  valuesSchema,
} from "./index";

const auth = vi.hoisted(() => ({
  user: { id: "mj-account", email: "mariejade.b@hotmail.com", name: "MJ" } as {
    id: string;
    email: string;
    name: string;
  } | null,
}));
vi.mock("void/auth", () => ({ getUser: () => auth.user }));
vi.mock("void/db", () => ({ db: {} }));
vi.mock("void/email", () => ({ sendEmail: vi.fn() }));
vi.mock("void/env", () => ({
  env: { OWNER_EMAIL: "yan.buss22@gmail.com", MJ_EMAIL: "mariejade.b@hotmail.com" },
}));
beforeEach(() => {
  auth.user = { id: "mj-account", email: "mariejade.b@hotmail.com", name: "MJ" };
});

const requestId = "69af7593-23ad-4c27-b235-8a39a85b10d2";

describe("restaurant requests", () => {
  it("uses Québec's date instead of UTC around midnight", () => {
    expect(quebecDate(new Date("2026-12-03T02:00:00Z"))).toBe("2026-12-02");
    expect(restaurantDateAllowed("2026-12-02", new Date("2026-12-03T02:00:00Z"))).toBe(true);
    expect(restaurantDateAllowed("2026-12-01", new Date("2026-12-03T02:00:00Z"))).toBe(false);
  });
  it("rejects impossible dates and dates more than two years away", () => {
    expect(restaurantDateAllowed("2027-02-29", new Date("2026-12-02T16:00:00Z"))).toBe(false);
    expect(restaurantDateAllowed("2028-12-03", new Date("2026-12-02T16:00:00Z"))).toBe(false);
    expect(restaurantDateAllowed("2028-02-29", new Date("2026-12-02T16:00:00Z"))).toBe(true);
  });
  it("validates times and does not allow client-specified recipients", () => {
    const data = { requestId, name: "MJ", date: "2027-01-15", time: "18:30", message: "" };
    expect(restaurantSchema.safeParse(data).success).toBe(true);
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
