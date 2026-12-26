import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { CloudEnv } from "void";
import { Hono, type Handler } from "hono";
import { beforeEach, afterEach, describe, expect, it, vi } from "vite-plus/test";
import { sendEmail } from "void/email";
import journal from "../db/migrations/meta/_journal.json";
import { GET as readProfile, POST as writeProfile } from "../routes/api/booking-profile";
import { GET, POST } from "../routes/api/bookings";
import { runReminders as runCron } from "../crons/booking-reminders";
import {
  bookingSlots,
  availableSlots,
  cutoff,
  durations,
  reminderTime,
  type Availability,
} from "../shared/booking";

// Replay migrations in order so these tests exercise the deployed trigger definitions.
const migrations = journal.entries.map(({ tag }) =>
  readFileSync(`db/migrations/${tag}.sql`, "utf8"),
);
let sqlite: DatabaseSync;
vi.mock("void/db", async () => {
  const { drizzle } = await import("drizzle-orm/sqlite-proxy");
  return {
    ...(await import("drizzle-orm")),
    db: drizzle(async (sql, params, method) => {
      const stmt = sqlite.prepare(sql);
      const rows = stmt.all(...params).map((row) => Object.values(row));
      return { rows: method === "get" ? rows[0] : rows };
    }),
  };
});
vi.mock("void/email", () => ({ sendEmail: vi.fn() }));
const config = vi.hoisted(() => ({
  ASSETS: { fetch: vi.fn<typeof fetch>() },
  MJ_EMAIL: "mj@example.com",
  OWNER_EMAIL: "yan@example.com",
  TELNYX_API_KEY: "",
  TELNYX_FROM_NUMBER: "+14185550100",
  MJ_SMS_NUMBER: "+15145550111",
  OWNER_SMS_NUMBER: "+15815550123",
}));
vi.mock("void/env", () => ({ env: config }));
const session = vi.hoisted(() => ({ email: "", verified: true }));
vi.mock("void/auth", () => ({
  getUser: () => (session.email ? { email: session.email, emailVerified: session.verified } : null),
}));
const smsFetch = vi.fn<typeof fetch>();

const app = new Hono<CloudEnv>()
  .get("/", GET as Handler<CloudEnv>)
  .post("/", POST as Handler<CloudEnv>)
  .get("/profile", readProfile as Handler<CloudEnv>)
  .post("/profile", writeProfile as Handler<CloudEnv>);
const bindings = { RATE_LIMITER: { limit: async () => ({ success: true }) } };
const post = (body: object, origin = "http://localhost", path = "/") =>
  app.request(
    path,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify(body),
    },
    bindings,
  );
const now = Date.parse("2026-12-07T00:00Z");
const hour = 3600000;
const startsAt = Date.parse("2026-12-12T05:00Z"),
  next = startsAt + 4 * hour,
  later = startsAt + 8 * hour;
const durationMinutes = 240;
const book = {
  action: "book",
  durationMinutes,
  note: "Salut",
  startsAt,
  reminder: true,
};
const mail = vi.mocked(sendEmail);
function link(index: number) {
  const text = mail.mock.calls[index][0].text!;
  expect(text).toContain("https://camping.christmas/rendez-vous#invitation=");
  return text.split("#invitation=")[1];
}
async function available(minutes = durationMinutes) {
  return ((await (await app.request("/")).json()) as Availability).slots
    .filter((s) => s.maxMinutes >= minutes)
    .map((s) => s.startsAt);
}
beforeEach(() => {
  vi.stubEnv("DEV", false);
  config.ASSETS.fetch.mockReset();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  session.email = config.MJ_EMAIL;
  session.verified = true;
  config.TELNYX_API_KEY = "";
  config.MJ_SMS_NUMBER = "+15145550111";
  vi.stubGlobal(
    "fetch",
    smsFetch.mockReset().mockImplementation(async () => Response.json({ data: { id: "fake" } })),
  );
  sqlite = new DatabaseSync(":memory:");
  for (const migration of migrations) sqlite.exec(migration);
  mail.mockReset().mockResolvedValue({ ok: true, ids: [] });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  sqlite.close();
  vi.useRealTimers();
});

describe("durées et plages continues", () => {
  it("propose chaque heure, y compris samedi, dimanche et minuit", () => {
    const free = availableSlots(now, []);
    expect(durations).toEqual(Array.from({ length: 18 }, (_, i) => (i + 1) * 240));
    expect(free.filter((s) => s.startsAt >= startsAt && s.startsAt < startsAt + 48 * hour)).toEqual(
      Array.from({ length: 48 }, (_, i) => ({ startsAt: startsAt + i * hour, maxMinutes: 4320 })),
    );
    expect(bookingSlots(now)).not.toContain(startsAt + hour / 2);
  });
  it.each([
    ["2027-03-14T05:00Z", 23],
    ["2027-11-07T04:00Z", 25],
  ] as const)("compte les heures réelles du %s", (midnight, count) => {
    const start = Date.parse(midnight);
    const slots = bookingSlots(start - 86400000);
    const date = new Intl.DateTimeFormat("fr-CA", { timeZone: "America/Toronto" });
    expect(slots.filter((t) => date.format(t) === date.format(start))).toEqual(
      Array.from({ length: count }, (_, i) => start + hour * i),
    );
  });
  it.each([0, -240, 30, 60, 239, 241, 300, 4321, 4560, 4.5, "240", null])(
    "refuse une durée en minutes invalide (%s)",
    async (bad) => {
      expect((await post({ ...book, durationMinutes: bad })).status).toBe(400);
      expect(mail).not.toHaveBeenCalled();
    },
  );
  it("réserve 72 h, empêche les chevauchements de part et d’autre et conserve les plages adjacentes", async () => {
    config.TELNYX_API_KEY = "fake";
    expect((await post({ ...book, durationMinutes: 4320 })).status).toBe(201);
    expect(mail.mock.calls[0][0].text).toContain("72 h");
    expect(smsFetch.mock.calls[0][1]?.body).toContain("72 h");
    const slots = await available();
    for (const delta of [-3, 0, 1, 23, 48, 71]) {
      const start = startsAt + delta * hour;
      expect(slots).not.toContain(start);
      expect((await post({ ...book, startsAt: start })).status).toBe(409);
    }
    expect(await available(480)).not.toContain(startsAt - 4 * hour);
    for (const delta of [-4, 72]) {
      const start = startsAt + delta * hour;
      expect(slots).toContain(start);
      expect((await post({ ...book, startsAt: start })).status).toBe(201);
    }
    vi.setSystemTime(startsAt + 25 * hour);
    await runCron(Date.now());
    expect(await available()).not.toContain(startsAt + 50 * hour);
    expect((await post({ ...book, startsAt: startsAt + 50 * hour })).status).toBe(409);
  });
  it("accepte une seule de deux propositions simultanées dont les débuts diffèrent", async () => {
    const responses = await Promise.all([
      post({ ...book, durationMinutes: 480 }),
      post({ ...book, startsAt: startsAt + hour }),
    ]);
    expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect(mail).toHaveBeenCalledTimes(2);
  });
  it("déplace une réservation sur une partie de sa propre plage et protège la réservation voisine", async () => {
    await post({ ...book, durationMinutes: 720 });
    await post({ ...book, startsAt: startsAt + 24 * hour });
    session.email = config.OWNER_EMAIL;
    const token = link(0);
    const alternatives = (await (
      await post({ action: "alternatives", token })
    ).json()) as Availability;
    expect(alternatives.slots).toContainEqual({ startsAt: next, maxMinutes: 1200 });
    const move = { action: "reschedule", token, startsAt, next };
    expect((await post({ ...move, durationMinutes: 360 })).status).toBe(400);
    expect((await post({ ...move, durationMinutes: 1440 })).status).toBe(409);
    expect(await (await post({ action: "view", token })).json()).toMatchObject({
      startsAt,
      durationMinutes: 720,
    });
    expect(await (await post({ ...move, durationMinutes: 1200 })).json()).toMatchObject({
      startsAt: next,
      durationMinutes: 1200,
    });
    expect(await available()).toContain(startsAt);
  });
});

describe("rendez-vous privés", () => {
  it("uses Québec hours across the spring clock change and excludes the exact cutoff", () => {
    const slots = bookingSlots(Date.parse("2027-03-12T00:00Z"));
    expect(slots[0]).toBe(Date.parse("2027-03-12T05:00Z"));
    expect(slots).toContain(Date.parse("2027-03-14T07:00Z"));
    expect(bookingSlots(cutoff(startsAt))).not.toContain(startsAt);
    expect(reminderTime(startsAt, startsAt - 12 * 3600000)).toBeNull();
  });

  it.each([
    ["", true],
    ["autre@example.com", true],
    [config.MJ_EMAIL, false],
  ] as const)(
    "interdit la consultation et les envois sans compte autorisé (%s)",
    async (email, verified) => {
      await post(book);
      const token = link(0);
      mail.mockClear();
      config.TELNYX_API_KEY = "fake";
      session.email = email;
      session.verified = verified;
      for (const path of ["/", "/?host=Yan", "/profile"]) {
        const response = await app.request(path);
        expect(response.status).toBe(401);
        expect(response.headers.get("Cache-Control")).toContain("no-store");
      }
      for (const action of ["view", "alternatives", "confirm", "reschedule"])
        expect((await post({ action, token, startsAt, next })).status).toBe(401);
      expect((await post(book)).status).toBe(401);
      expect((await post({ action: "test" }, undefined, "/profile")).status).toBe(401);
      expect((await post({ action: "save" }, undefined, "/profile")).status).toBe(401);
      expect(mail).not.toHaveBeenCalled();
      expect(smsFetch).not.toHaveBeenCalled();
    },
  );

  it.each(["", "+12125550100", config.OWNER_SMS_NUMBER])(
    "ferme le calendrier si les numéros sont absents, invalides ou identiques (%s)",
    async (number) => {
      await post(book);
      mail.mockClear();
      config.MJ_SMS_NUMBER = number;
      expect((await app.request("/")).status).toBe(401);
      expect((await post(book)).status).toBe(401);
      await runCron(cutoff(startsAt));
      expect(mail).not.toHaveBeenCalled();
    },
  );

  it("réserve la plage une fois pour les deux comptes et refuse les coordonnées fournies", async () => {
    expect((await post(book, "https://example.org")).status).toBe(403);
    for (const extra of [
      { host: "Yan" },
      { email: "autre@example.com" },
      { phone: config.MJ_SMS_NUMBER },
      { sms: { phone: config.OWNER_SMS_NUMBER, consent: true } },
    ])
      expect((await post({ ...book, ...extra })).status).toBe(400);
    expect((await post({ ...book, startsAt: startsAt + 1 })).status).toBe(409);
    const results = await Promise.all([post(book), post(book)]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect(await results.find((r) => r.status === 201)!.json()).toEqual({
      host: "MJ",
      startsAt,
      durationMinutes,
      notified: true,
      smsOk: true,
    });
    expect(await available()).not.toContain(startsAt);
    session.email = config.OWNER_EMAIL;
    expect(await available()).not.toContain(startsAt);
    expect((await post(book)).status).toBe(409);
    expect((await post({ ...book, startsAt: next })).status).toBe(201);
    expect(mail.mock.calls.map(([m]) => m.to)).toEqual([
      config.OWNER_EMAIL,
      config.MJ_EMAIL,
      config.MJ_EMAIL,
      config.OWNER_EMAIL,
    ]);
  });

  it.each([config.MJ_EMAIL, config.OWNER_EMAIL])(
    "lie chaque lien au bon compte quand %s invite",
    async (sender) => {
      session.email = sender;
      await post(book);
      const guest = link(0),
        host = link(1);
      expect(guest).not.toEqual(host);
      for (const [email, own, wrong, status] of [
        [sender, host, guest, "waiting"],
        [sender === config.MJ_EMAIL ? config.OWNER_EMAIL : config.MJ_EMAIL, guest, host, "respond"],
      ]) {
        session.email = email;
        expect(await (await post({ action: "view", token: own })).json()).toMatchObject({ status });
        for (const request of [
          { action: "view" },
          { action: "alternatives" },
          { action: "confirm", startsAt },
          { action: "reschedule", durationMinutes, startsAt, next },
        ])
          expect((await post({ ...request, token: wrong })).status).toBe(404);
      }
      expect(mail).toHaveBeenCalledTimes(2);
    },
  );

  it("requires a free replacement and alternates who may respond", async () => {
    await post(book);
    await post({ ...book, startsAt: later });
    const guest = link(0),
      host = link(1);
    session.email = config.OWNER_EMAIL;
    const proposal = { action: "reschedule", durationMinutes, token: guest, startsAt };
    expect((await post({ ...proposal, action: "cancel" })).status).toBe(400);
    expect((await post(proposal)).status).toBe(400);
    expect((await post({ ...proposal, next: startsAt })).status).toBe(409);
    expect((await post({ ...proposal, next: later })).status).toBe(409);
    expect(await available()).not.toContain(startsAt);
    expect((await post({ ...proposal, next })).status).toBe(200);
    expect(await available()).toContain(startsAt);
    expect(await available()).not.toContain(next);
    expect((await post({ action: "confirm", startsAt: next, token: guest })).status).toBe(403);
    session.email = config.MJ_EMAIL;
    expect((await post({ action: "confirm", startsAt, token: host })).status).toBe(409);
    expect((await post({ ...proposal, startsAt: next, next: startsAt, token: host })).status).toBe(
      200,
    );
    session.email = config.OWNER_EMAIL;
    const confirm = { action: "confirm", token: guest, startsAt };
    expect((await post(confirm)).status).toBe(200);
    expect((await post(confirm)).status).toBe(200);
    expect(mail).toHaveBeenCalledTimes(10);
  });

  it("enforces the four-hour deadline for both confirmation and changes", async () => {
    await post(book);
    vi.setSystemTime(startsAt - 4 * 3600000);
    session.email = config.OWNER_EMAIL;
    const current = { token: link(0) };
    expect((await post({ ...current, startsAt, action: "confirm" })).status).toBe(403);
    expect(
      (await post({ ...current, startsAt, action: "reschedule", durationMinutes, next })).status,
    ).toBe(403);
    expect(await (await post({ ...current, action: "view" })).json()).toMatchObject({
      status: "confirmed",
      editable: false,
    });
  });

  it("moves the reminder with the proposal, honors opt-out and claims it only once", async () => {
    await post(book);
    await post({ ...book, startsAt: later, reminder: false });
    session.email = config.OWNER_EMAIL;
    await post({ action: "reschedule", durationMinutes, token: link(0), startsAt, next });
    mail.mockClear();
    await runCron(startsAt - 12 * 3600000);
    expect(mail).not.toHaveBeenCalled();
    await runCron(next - 12 * 3600000);
    await runCron(next - 12 * 3600000);
    await runCron(later - 12 * 3600000);
    expect(mail).toHaveBeenCalledTimes(1);
    expect(mail.mock.calls[0][0].to).toBe("mj@example.com");
  });

  it("releases a slot if the invitation cannot be sent", async () => {
    mail.mockRejectedValueOnce(new Error("unavailable"));
    expect((await post(book)).status).toBe(502);
    expect(await available()).toContain(startsAt);
  });
});

describe("Telnyx booking notifications", () => {
  it("sends only the schedule by SMS for booking, replacement, confirmation and reminder", async () => {
    config.TELNYX_API_KEY = "fake";
    expect((await post(book)).status).toBe(201);
    session.email = config.OWNER_EMAIL;
    await post({ action: "reschedule", durationMinutes, token: link(0), startsAt, next });
    session.email = config.MJ_EMAIL;
    await post({ action: "confirm", token: link(1), startsAt: next });
    await runCron(next - 12 * 3600000);
    expect(smsFetch).toHaveBeenCalledTimes(8);
    const texts = [];
    for (const [url, options] of smsFetch.mock.calls) {
      expect(url).toBe("https://api.telnyx.com/v2/messages");
      expect(options?.headers).toMatchObject({ Authorization: "Bearer fake" });
      if (typeof options?.body !== "string") throw new Error("Expected a JSON request");
      const { from, to, text } = JSON.parse(options.body);
      expect(from).toEqual(config.TELNYX_FROM_NUMBER);
      expect([config.MJ_SMS_NUMBER, "+15815550123"]).toContain(to);
      expect(text).toContain("STOP");
      expect(text).not.toMatch(/invitation=|Alice|Salut|example.com/);
      if (to === "+15815550123") texts.push(text);
    }
    expect(texts).toEqual(
      ["Invitation", "proposition", "confirmé", "Rappel"].map((part) =>
        expect.stringContaining(part),
      ),
    );
  });
  it("keeps the email booking if Telnyx rejects an opted-out destination", async () => {
    config.TELNYX_API_KEY = "fake";
    smsFetch.mockResolvedValueOnce(Response.json({ errors: [{ code: "40300" }] }, { status: 403 }));
    expect(await (await post(book)).json()).toMatchObject({
      notified: true,
      smsOk: false,
    });
    expect(mail).toHaveBeenCalledTimes(2);
    expect(await available()).not.toContain(startsAt);
  });
});

describe("confirmation définitive", () => {
  it.each([false, true])(
    "confirme les deux personnes une seule fois à 4 h, même sans rappel (déjà accepté : %s)",
    async (accepted) => {
      await post({ ...book, reminder: false });
      const token = link(0);
      session.email = config.OWNER_EMAIL;
      if (accepted) await post({ action: "confirm", token, startsAt });
      mail.mockClear();
      const deadline = cutoff(startsAt);
      await runCron(deadline - 1);
      expect(mail).not.toHaveBeenCalled();
      await runCron(deadline);
      await runCron(deadline + 300000);
      expect(mail.mock.calls.map(([m]) => m.to)).toEqual([config.OWNER_EMAIL, config.MJ_EMAIL]);
      for (const [message] of mail.mock.calls) {
        expect(message.text).toContain("maintenant confirmé");
        expect(message.text).not.toContain("#invitation");
      }
    },
  );
  it("privilégie le texto et reprend uniquement un courriel manqué pour la nouvelle heure", async () => {
    config.TELNYX_API_KEY = "fake";
    await post({ ...book, reminder: false });
    await post({ action: "save", name: "MJ", photo: null, consent: false }, undefined, "/profile");
    expect(smsFetch.mock.invocationCallOrder[0]).toBeLessThan(mail.mock.invocationCallOrder[0]);
    session.email = config.OWNER_EMAIL;
    await post({ action: "reschedule", durationMinutes, token: link(0), startsAt, next });
    smsFetch.mockClear();
    mail.mockClear().mockRejectedValueOnce(new Error("indisponible"));
    await runCron(cutoff(startsAt));
    expect(mail).not.toHaveBeenCalled();
    await runCron(cutoff(next));
    await runCron(cutoff(next) + 300000);
    expect(smsFetch).toHaveBeenCalledTimes(1);
    expect(smsFetch.mock.calls[0][1]?.body).toContain("plus possible de l’annuler");
    expect(mail.mock.calls.map(([m]) => m.to)).toEqual(["mj@example.com", "mj@example.com"]);
  });
});

describe("profils de rendez-vous", () => {
  const save = {
    action: "save",
    name: "Marie",
    photo: "data:image/webp;base64,UklGRkY=",
    consent: true,
  };
  const profile = (data: object) => post(data, undefined, "/profile");
  it("capture les textos locaux sans clé, même si une clé est ajoutée ensuite", async () => {
    vi.stubEnv("DEV", true);
    const capture = config.ASSETS.fetch.mockImplementation(
      async () => new Response(null, { status: 204 }),
    );
    expect(await (await app.request("/profile")).json()).toMatchObject({ smsEnabled: true });
    expect(await (await profile({ action: "test" })).json()).toMatchObject({
      message: expect.stringContaining("boîte locale"),
    });
    config.TELNYX_API_KEY = "fake";
    await post(book);
    await runCron(startsAt - 12 * hour);
    await runCron(cutoff(startsAt));
    expect(capture).toHaveBeenCalledTimes(7);
    for (const [url, options] of capture.mock.calls) {
      expect(url).toBe("http://localhost/__dev/sms");
      expect(options?.headers).not.toHaveProperty("Authorization");
      expect(JSON.parse(options?.body as string)).toMatchObject({
        recipient: expect.stringMatching(/^(MJ|Yan)$/),
        lastFour: expect.stringMatching(/^(0111|0123)$/),
        text: expect.stringContaining("Camping à MJ"),
      });
      expect(options?.body).not.toMatch(/\+1\d{10}|Salut|invitation=|hostToken|example.com/);
    }
    expect(smsFetch).not.toHaveBeenCalled();
  });
  it("ne contacte jamais Telnyx si la boîte locale échoue", async () => {
    vi.stubEnv("DEV", true);
    config.TELNYX_API_KEY = "fake";
    config.ASSETS.fetch
      .mockRejectedValueOnce(new Error())
      .mockResolvedValueOnce(new Response("SPA"));
    expect((await profile({ action: "test" })).status).toBe(502);
    expect((await profile({ action: "test" })).status).toBe(502);
    expect(smsFetch).not.toHaveBeenCalled();
  });
  it("réserve les coordonnées et les essais à son propre compte", async () => {
    config.TELNYX_API_KEY = "fake";
    expect((await profile({ ...save, host: "Yan" })).status).toBe(400);
    expect((await profile({ ...save, phone: "+14185550134" })).status).toBe(400);
    expect((await profile(save)).status).toBe(200);
    expect(await (await app.request("/profile")).json()).toMatchObject({ phone: "••• ••• 0111" });
    expect((await profile({ action: "test", phone: "+14185550134" })).status).toBe(400);
    expect((await profile({ action: "test" })).status).toBe(200);
    expect(smsFetch.mock.calls[0][1]?.body).toContain(config.MJ_SMS_NUMBER);
    expect(smsFetch.mock.calls[0][1]?.body).toContain("texto d’essai");
    session.email = config.OWNER_EMAIL;
    const page = await (await app.request("/?host=Yan")).json();
    expect(page).toMatchObject({ invitee: { name: "Marie", host: "MJ", photo: save.photo } });
    expect(JSON.stringify(page)).not.toContain("5145550111");
    expect((await profile({ action: "test" })).status).toBe(200);
    expect(smsFetch.mock.calls[1][1]?.body).toContain(config.OWNER_SMS_NUMBER);
    expect(smsFetch).toHaveBeenCalledTimes(2);
  });
  it("respecte le retrait des textos pour les deux rôles", async () => {
    config.TELNYX_API_KEY = "fake";
    await profile({ ...save, consent: false });
    expect((await profile({ action: "test" })).status).toBe(400);
    await post(book);
    session.email = config.OWNER_EMAIL;
    await post({ ...book, startsAt: next });
    await runCron(startsAt - 12 * hour);
    await runCron(next - 12 * hour);
    await runCron(cutoff(startsAt));
    await runCron(cutoff(next));
    // Two invitations, two reminders and two final notices for Yan only.
    expect(smsFetch).toHaveBeenCalledTimes(6);
    for (const [, options] of smsFetch.mock.calls)
      expect(options?.body).toContain(config.OWNER_SMS_NUMBER);
  });
});
