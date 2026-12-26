import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { CloudEnv } from "void";
import { Hono, type Handler } from "hono";
import { beforeEach, afterEach, describe, expect, it, vi } from "vite-plus/test";
import { sendEmail } from "void/email";
import journal from "../db/migrations/meta/_journal.json";
import { GET as readProfile, POST as writeProfile } from "../routes/api/booking-profile";
import { GET, POST } from "../routes/api/bookings";
import { GET as video, POST as watch } from "../routes/api/suspension";
import { GET as logs } from "../routes/logs";
import { runReminders as runCron } from "../crons/booking-reminders";
import { cutoff, type AgendaEntry, type Availability } from "../shared/booking";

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
  .get("/video", video as Handler<CloudEnv>)
  .post("/video", watch as Handler<CloudEnv>)
  .get("/logs", logs as Handler<CloudEnv>)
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
const profile = (data: object) => post(data, undefined, "/profile");
const now = Date.parse("2026-12-07T00:00Z");
const hour = 3600000;
const startsAt = Date.parse("2026-12-12T05:00Z"),
  next = startsAt + 4 * hour,
  later = startsAt + 8 * hour;
const durationMinutes = 240;
const reviewed = { durationMinutes, theirs: false };
const commitments = { noPersonalQuestions: true, noPersonalDetails: true };
const book = {
  ...commitments,
  action: "book",
  protection: false,
  durationMinutes,
  note: "Salut",
  startsAt,
  reminder: true,
};
async function agendaToken(time = startsAt) {
  const entries = (await (await post({ action: "agenda" })).json()) as AgendaEntry[];
  return entries.find((entry) => entry.startsAt === time)!.token;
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
  config.TELNYX_API_KEY = "fake";
  config.MJ_SMS_NUMBER = "+15145550111";
  vi.stubGlobal(
    "fetch",
    smsFetch.mockReset().mockImplementation(async () => Response.json({ data: { id: "fake" } })),
  );
  sqlite = new DatabaseSync(":memory:");
  for (const migration of migrations) sqlite.exec(migration);
  vi.mocked(sendEmail).mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  sqlite.close();
  vi.useRealTimers();
  expect(sendEmail).not.toHaveBeenCalled();
});

describe("durées et plages continues", () => {
  it("refuse une invitation sans durée explicite", async () => {
    expect((await post({ ...book, durationMinutes: undefined })).status).toBe(400);
    expect(smsFetch).not.toHaveBeenCalled();
    expect(await available()).toContain(startsAt);
  });
  it("réserve 72 h, empêche les chevauchements de part et d’autre et conserve les plages adjacentes", async () => {
    expect((await post({ ...book, durationMinutes: 4320 })).status).toBe(201);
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
    expect(smsFetch).toHaveBeenCalledTimes(2);
  });
  it("déplace une réservation sur une partie de sa propre plage et protège la réservation voisine", async () => {
    await post({ ...book, durationMinutes: 720 });
    await post({ ...book, startsAt: startsAt + 24 * hour });
    session.email = config.OWNER_EMAIL;
    const token = await agendaToken();
    const alternatives = (await (
      await post({ action: "alternatives", token })
    ).json()) as Availability;
    expect(alternatives.slots).toContainEqual({ startsAt: next, maxMinutes: 1200 });
    const move = { ...commitments, action: "reschedule", protection: true, token, startsAt, next };
    expect((await post(move)).status).toBe(400);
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
  it.each(["noPersonalQuestions", "noPersonalDetails"])(
    "exige l’engagement %s avant toute invitation, confirmation ou nouvelle proposition",
    async (field) => {
      for (const value of [undefined, false, "true"]) {
        expect((await post({ ...book, [field]: value })).status).toBe(400);
      }
      expect(smsFetch).not.toHaveBeenCalled();
      expect((await post(book)).status).toBe(201);
      session.email = config.OWNER_EMAIL;
      const reply = {
        ...commitments,
        token: await agendaToken(),
        startsAt,
        protection: true,
        [field]: false,
      };
      expect((await post({ ...reply, action: "confirm" })).status).toBe(400);
      expect((await post({ ...reply, action: "reschedule", next, durationMinutes })).status).toBe(
        400,
      );
      expect(await (await post({ action: "view", token: reply.token })).json()).toMatchObject({
        startsAt,
        status: "respond",
        protection: { mine: null, theirs: false },
      });
      expect(smsFetch).toHaveBeenCalledTimes(2);
    },
  );

  it.each([config.MJ_EMAIL, config.OWNER_EMAIL])(
    "exige les deux réponses lorsque %s invite",
    async (email) => {
      session.email = email;
      for (const protection of [undefined, null, "non", [true, false]])
        expect((await post({ ...book, protection })).status).toBe(400);
      expect((await post({ ...book, guestProtection: true })).status).toBe(400);
      expect((await post(book)).status).toBe(201);
      const host = await agendaToken();
      const view = async (token: string) => (await post({ action: "view", token })).json();
      expect(await view(host)).toMatchObject({
        status: "waiting",
        protection: { mine: false, theirs: null },
      });
      expect(await (await app.request("/")).text()).not.toContain("protection");
      session.email = email === config.MJ_EMAIL ? config.OWNER_EMAIL : config.MJ_EMAIL;
      const guest = await agendaToken();
      expect((await post({ action: "view", token: host })).status).toBe(404);
      const confirm = { ...commitments, action: "confirm", startsAt, token: guest };
      expect((await post(confirm)).status).toBe(400);
      expect((await post({ ...confirm, action: "reschedule", next, durationMinutes })).status).toBe(
        400,
      );
      expect((await post({ ...confirm, protection: false, hostProtection: true })).status).toBe(
        400,
      );
      expect(await view(guest)).toMatchObject({
        status: "respond",
        protection: { mine: null, theirs: false },
      });
      expect(await (await post({ ...confirm, reviewed, protection: true })).json()).toMatchObject({
        status: "confirmed",
        protection: { mine: true, theirs: false },
      });
      session.email = email;
      expect(await view(host)).toMatchObject({
        status: "confirmed",
        protection: { mine: false, theirs: true },
      });
      expect(JSON.stringify(smsFetch.mock.calls)).not.toMatch(/protection|condom|pénétration/i);
    },
  );
  it("refuse la confirmation depuis une ancienne page ou un récapitulatif périmé", async () => {
    session.email = config.OWNER_EMAIL;
    await post(book);
    session.email = config.MJ_EMAIL;
    const token = await agendaToken();
    const reply = { ...commitments, action: "confirm", token, startsAt, protection: true };
    for (const stale of [
      undefined,
      { ...reviewed, theirs: true },
      { ...reviewed, durationMinutes: 720 },
    ]) {
      const response = await post({ ...reply, reviewed: stale });
      expect(response.status).toBe(409);
      expect(await response.text()).toContain("Actualise");
    }
    expect(smsFetch).toHaveBeenCalledTimes(2);
    expect(await (await post({ action: "view", token })).json()).toMatchObject({
      status: "respond",
      protection: { mine: null, theirs: false },
    });
    expect(await (await post({ ...reply, reviewed })).json()).toMatchObject({
      status: "confirmed",
      protection: { mine: true, theirs: false },
    });
  });

  it("conserve les confirmations antérieures sans inventer de réponses", async () => {
    await post(book);
    const token = await agendaToken();
    sqlite.exec(
      "UPDATE bookings SET awaiting = 'none', host_protection = NULL, guest_protection = NULL",
    );
    expect(await (await post({ action: "view", token })).json()).toMatchObject({
      status: "confirmed",
      canReschedule: false,
      protection: { mine: null, theirs: null },
    });
    expect((await post({ action: "alternatives", token })).status).toBe(403);
  });

  it.each([true, false])(
    "verrouille la plage dès la confirmation, peu importe la réponse privée (%s)",
    async (protection) => {
      await post(book);
      const host = await agendaToken();
      session.email = config.OWNER_EMAIL;
      const guest = await agendaToken();
      const confirm = {
        ...commitments,
        action: "confirm",
        reviewed,
        token: guest,
        startsAt,
        protection,
      };
      expect(await (await post(confirm)).json()).toMatchObject({
        status: "confirmed",
        canReschedule: false,
        protection: { mine: protection, theirs: false },
      });
      expect(smsFetch.mock.calls[2][1]?.body).toContain("L’heure et la durée sont fixes.");
      expect(smsFetch.mock.calls[2][1]?.body).not.toContain("Pour annuler");
      for (const [email, token] of [
        [config.OWNER_EMAIL, guest],
        [config.MJ_EMAIL, host],
      ]) {
        session.email = email;
        expect(await (await post({ action: "view", token })).json()).toMatchObject({
          status: "confirmed",
          canReschedule: false,
          startsAt,
        });
        expect((await post({ action: "alternatives", token })).status).toBe(403);
        expect(
          (
            await post({
              ...commitments,
              action: "reschedule",
              token,
              startsAt,
              next,
              protection,
              durationMinutes,
            })
          ).status,
        ).toBe(403);
      }
      expect(smsFetch).toHaveBeenCalledTimes(4);
      expect(await available()).not.toContain(startsAt);
      expect(await available()).toContain(next);
    },
  );

  it("permet de décliner jusqu'au début avec une nouvelle plage et redemande les réponses", async () => {
    await post(book);
    const host = await agendaToken();
    smsFetch.mockClear();
    vi.setSystemTime(startsAt - hour);
    await runCron(Date.now());
    expect(smsFetch).not.toHaveBeenCalled();
    expect(await (await post({ action: "view", token: host })).json()).toMatchObject({
      status: "waiting",
      canReschedule: false,
    });
    session.email = config.OWNER_EMAIL;
    const guest = await agendaToken();
    expect(await (await post({ action: "view", token: guest })).json()).toMatchObject({
      status: "respond",
      canReschedule: true,
    });
    const move = {
      ...commitments,
      action: "reschedule",
      token: guest,
      startsAt,
      durationMinutes,
      protection: false,
    };
    expect((await post(move)).status).toBe(400);
    expect((await post({ ...move, next: startsAt + hour })).status).toBe(409);
    expect(await (await post({ ...move, next })).json()).toMatchObject({
      status: "waiting",
      startsAt: next,
      protection: { mine: false, theirs: null },
    });
    session.email = config.MJ_EMAIL;
    expect(
      await (
        await post({
          ...commitments,
          action: "confirm",
          reviewed,
          token: host,
          startsAt: next,
          protection: true,
        })
      ).json(),
    ).toMatchObject({
      status: "confirmed",
      canReschedule: false,
      protection: { mine: true, theirs: false },
    });
  });

  it("envoie un seul avis final par personne en cas de confirmation tardive", async () => {
    await post(book);
    smsFetch.mockClear();
    vi.setSystemTime(cutoff(startsAt));
    session.email = config.OWNER_EMAIL;
    const guest = await agendaToken();
    expect(
      await (
        await post({
          ...commitments,
          action: "confirm",
          reviewed,
          token: guest,
          startsAt,
          protection: false,
        })
      ).json(),
    ).toMatchObject({
      status: "confirmed",
      canReschedule: false,
      protection: { mine: false, theirs: false },
    });
    await runCron(Date.now());
    await runCron(Date.now());
    expect(smsFetch).toHaveBeenCalledTimes(2);
  });
  it("interdit la consultation et les envois si le courriel du compte n’est pas vérifié", async () => {
    await post(book);
    const token = await agendaToken();
    smsFetch.mockClear();
    session.verified = false;
    for (const path of ["/", "/?host=Yan", "/profile"]) {
      const response = await app.request(path);
      expect(response.status).toBe(401);
      expect(response.headers.get("Cache-Control")).toContain("no-store");
    }
    for (const action of ["agenda", "view", "alternatives", "confirm", "reschedule"])
      expect((await post({ action, token, startsAt, next })).status).toBe(401);
    expect((await post(book)).status).toBe(401);
    expect((await post({ action: "test" }, undefined, "/profile")).status).toBe(401);
    expect((await post({ action: "save" }, undefined, "/profile")).status).toBe(401);
    expect(smsFetch).not.toHaveBeenCalled();
  });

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
    expect(
      smsFetch.mock.calls.map(([, options]) => JSON.parse(options!.body as string).to),
    ).toEqual([
      config.OWNER_SMS_NUMBER,
      config.MJ_SMS_NUMBER,
      config.MJ_SMS_NUMBER,
      config.OWNER_SMS_NUMBER,
    ]);
  });

  it("liste uniquement les liens du compte connecté et ses rendez-vous non terminés dans l’ordre", async () => {
    const agenda = () => post({ action: "agenda" });
    expect(await (await agenda()).json()).toEqual([]);
    await post({ ...book, startsAt: later });
    const firstHost = await agendaToken(later);
    session.email = config.OWNER_EMAIL;
    const firstGuest = await agendaToken(later);
    expect(firstGuest).not.toBe(firstHost);
    await post(book);
    const secondHost = await agendaToken();
    const response = await agenda();
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await response.json()).toEqual([
      { token: secondHost, status: "waiting", startsAt, durationMinutes },
      { token: firstGuest, status: "respond", startsAt: later, durationMinutes },
    ]);
    session.email = config.MJ_EMAIL;
    const secondGuest = await agendaToken();
    expect(secondGuest).not.toBe(secondHost);
    expect(await (await agenda()).json()).toEqual([
      { token: secondGuest, status: "respond", startsAt, durationMinutes },
      { token: firstHost, status: "waiting", startsAt: later, durationMinutes },
    ]);
    expect((await post({ action: "agenda", host: "Yan" })).status).toBe(400);
    session.email = "third@example.com";
    expect((await agenda()).status).toBe(401);
    session.email = "";
    expect((await agenda()).status).toBe(401);
  });

  it("affiche le rendez-vous en cours et ses réponses en lecture seule jusqu’à la fin exacte", async () => {
    await post(book);
    session.email = config.OWNER_EMAIL;
    const token = await agendaToken();
    const confirm = { ...commitments, action: "confirm", token, startsAt, protection: true };
    await post({ ...confirm, reviewed });
    const agenda = async () => (await post({ action: "agenda" })).json();
    expect(await agenda()).toMatchObject([{ status: "confirmed" }]);
    for (const time of [startsAt, next - 1]) {
      vi.setSystemTime(time);
      expect(await agenda()).toMatchObject([{ status: "ongoing" }]);
      expect(await (await post({ action: "view", token })).json()).toMatchObject({
        status: "ongoing",
        protection: { mine: true, theirs: false },
        canReschedule: false,
        note: book.note,
        startsAt,
        durationMinutes,
      });
      expect((await post(confirm)).status).toBe(403);
      expect((await post({ action: "alternatives", token })).status).toBe(403);
      expect(
        (await post({ ...confirm, action: "reschedule", next: later, durationMinutes })).status,
      ).toBe(403);
    }
    vi.setSystemTime(next);
    expect(await agenda()).toEqual([]);
    expect((await post({ action: "view", token })).status).toBe(404);
  });

  it("ne transforme pas une invitation sans réponse en rendez-vous confirmé au début", async () => {
    await post(book);
    session.email = config.OWNER_EMAIL;
    const token = await agendaToken();
    vi.setSystemTime(startsAt);
    expect(await (await post({ action: "view", token })).json()).toMatchObject({
      status: "unconfirmed",
      canReschedule: false,
      protection: { mine: null, theirs: false },
    });
    expect(
      (await post({ ...commitments, action: "confirm", token, startsAt, protection: true })).status,
    ).toBe(403);
  });

  it("réserve chaque lien au bon compte", async () => {
    await post(book);
    const host = await agendaToken();
    session.email = config.OWNER_EMAIL;
    const guest = await agendaToken();
    expect(guest).not.toEqual(host);
    for (const [email, own, wrong, status] of [
      [config.MJ_EMAIL, host, guest, "waiting"],
      [config.OWNER_EMAIL, guest, host, "respond"],
    ]) {
      session.email = email;
      expect(await (await post({ action: "view", token: own })).json()).toMatchObject({ status });
      for (const request of [
        { action: "view" },
        { action: "alternatives" },
        { ...commitments, action: "confirm", protection: true, startsAt },
        { ...commitments, action: "reschedule", protection: true, durationMinutes, startsAt, next },
      ])
        expect((await post({ ...request, token: wrong })).status).toBe(404);
    }
    expect(smsFetch).toHaveBeenCalledTimes(2);
  });

  it("requires a free replacement and alternates who may respond", async () => {
    await post(book);
    await post({ ...book, startsAt: later });
    const host = await agendaToken();
    session.email = config.OWNER_EMAIL;
    const guest = await agendaToken();
    const proposal = {
      ...commitments,
      action: "reschedule",
      protection: true,
      durationMinutes,
      token: guest,
      startsAt,
    };
    expect((await post({ ...proposal, action: "cancel" })).status).toBe(400);
    expect((await post(proposal)).status).toBe(400);
    expect((await post({ ...proposal, next: startsAt })).status).toBe(409);
    expect((await post({ ...proposal, next: later })).status).toBe(409);
    expect(await available()).not.toContain(startsAt);
    expect((await post({ ...proposal, next })).status).toBe(200);
    expect(await available()).toContain(startsAt);
    expect(await available()).not.toContain(next);
    expect(
      (
        await post({
          ...commitments,
          action: "confirm",
          protection: true,
          startsAt: next,
          token: guest,
        })
      ).status,
    ).toBe(403);
    session.email = config.MJ_EMAIL;
    expect(
      (await post({ ...commitments, action: "confirm", protection: true, startsAt, token: host }))
        .status,
    ).toBe(409);
    expect((await post({ ...proposal, startsAt: next, next: startsAt, token: host })).status).toBe(
      200,
    );
    session.email = config.OWNER_EMAIL;
    const confirm = {
      ...commitments,
      action: "confirm",
      reviewed: { durationMinutes, theirs: true },
      protection: true,
      token: guest,
      startsAt,
    };
    expect((await post(confirm)).status).toBe(200);
    expect((await post(confirm)).status).toBe(200);
    expect(smsFetch).toHaveBeenCalledTimes(10);
  });

  it("moves the reminder with the proposal, honors opt-out and claims it only once", async () => {
    await post(book);
    await post({ ...book, startsAt: later, reminder: false });
    session.email = config.OWNER_EMAIL;
    await post({
      ...commitments,
      action: "reschedule",
      protection: true,
      durationMinutes,
      token: await agendaToken(),
      startsAt,
      next,
    });
    smsFetch.mockClear();
    await runCron(startsAt - 12 * 3600000);
    expect(smsFetch).not.toHaveBeenCalled();
    await runCron(next - 12 * 3600000);
    await runCron(next - 12 * 3600000);
    await runCron(later - 12 * 3600000);
    expect(smsFetch).toHaveBeenCalledTimes(2);
    expect(smsFetch.mock.calls[0][1]?.body).toContain(config.MJ_SMS_NUMBER);
    expect(smsFetch.mock.calls[1][1]?.body).toContain(config.OWNER_SMS_NUMBER);
  });

  it("releases a slot if the invitation cannot be sent", async () => {
    smsFetch.mockRejectedValueOnce(new Error("unavailable"));
    expect((await post(book)).status).toBe(502);
    expect(smsFetch).toHaveBeenCalledTimes(1);
    expect(await available()).toContain(startsAt);
  });

  it("releases the slot without sending email when Telnyx is not configured", async () => {
    config.TELNYX_API_KEY = "";
    expect((await post(book)).status).toBe(502);
    expect(smsFetch).not.toHaveBeenCalled();
    expect(await available()).toContain(startsAt);
  });

  it("does not fall back to Telnyx or email when the local inbox fails", async () => {
    vi.stubEnv("DEV", true);
    config.ASSETS.fetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
    expect((await post(book)).status).toBe(502);
    expect(config.ASSETS.fetch).toHaveBeenCalledTimes(1);
    expect(smsFetch).not.toHaveBeenCalled();
    expect(await available()).toContain(startsAt);
  });

  it("keeps a confirmed booking and reports a failed text without emailing", async () => {
    expect((await post(book)).status).toBe(201);
    session.email = config.OWNER_EMAIL;
    const token = await agendaToken();
    smsFetch.mockClear().mockResolvedValueOnce(new Response(null, { status: 400 }));
    const result = await post({
      ...commitments,
      action: "confirm",
      protection: true,
      reviewed,
      token,
      startsAt,
    });
    expect(await result.json()).toMatchObject({
      status: "confirmed",
      smsOk: false,
      notified: false,
    });
    expect(smsFetch).toHaveBeenCalledTimes(2);
    expect(await (await post({ action: "view", token })).json()).toMatchObject({
      status: "confirmed",
    });
  });
});

describe("Telnyx booking notifications", () => {
  it("includes the calendar URL only in texts that need a reply", async () => {
    expect((await post(book)).status).toBe(201);
    session.email = config.OWNER_EMAIL;
    await post({
      ...commitments,
      action: "reschedule",
      protection: true,
      durationMinutes,
      token: await agendaToken(),
      startsAt,
      next,
    });
    session.email = config.MJ_EMAIL;
    await post({
      ...commitments,
      action: "confirm",
      reviewed: { durationMinutes, theirs: true },
      protection: true,
      token: await agendaToken(next),
      startsAt: next,
    });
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
      expect(text).not.toMatch(/invitation=|Alice|Salut|example.com|protection|condom|pénétration/);
      const needsReply =
        (to === config.OWNER_SMS_NUMBER && text.includes("Invitation")) ||
        (to === config.MJ_SMS_NUMBER && text.includes("Nouvelle proposition"));
      if (needsReply)
        expect(text).toContain(
          "(Québec). Confirme ou propose une autre heure sur https://camping.christmas/rendez-vous. STOP",
        );
      else expect(text).not.toContain("https://");
      if (to === config.OWNER_SMS_NUMBER) texts.push(text);
    }
    expect(texts).toEqual(
      ["Invitation", "proposition", "confirmé", "Rappel"].map((part) =>
        expect.stringContaining(part),
      ),
    );
  });

  it("links to the calendar in a pending reminder without exposing either invitation token", async () => {
    await post(book);
    const host = await agendaToken();
    session.email = config.OWNER_EMAIL;
    const guest = await agendaToken();
    smsFetch.mockClear();
    await runCron(startsAt - 12 * hour);
    expect(smsFetch).toHaveBeenCalledTimes(2);
    for (const [, options] of smsFetch.mock.calls) {
      const { to, text } = JSON.parse(options!.body as string);
      if (to === config.OWNER_SMS_NUMBER)
        expect(text).toContain("https://camping.christmas/rendez-vous. STOP");
      else expect(text).not.toContain("https://");
      expect(text).not.toContain(guest);
      expect(text).not.toContain(host);
    }
  });
});

describe("profils de rendez-vous", () => {
  const save = {
    action: "save",
    name: "Marie",
    photo: "data:image/webp;base64,UklGRkY=",
    consent: true,
  };
  it("capture les textos locaux sans clé, même si une clé est ajoutée ensuite", async () => {
    vi.stubEnv("DEV", true);
    config.TELNYX_API_KEY = "";
    const capture = config.ASSETS.fetch.mockImplementation(
      async () => new Response(null, { status: 204 }),
    );
    expect(await (await app.request("/profile")).json()).toMatchObject({ smsEnabled: true });
    expect(await (await profile({ action: "test" })).json()).toMatchObject({
      message: expect.stringContaining("boîte locale"),
    });
    config.TELNYX_API_KEY = "fake";
    await post(book);
    session.email = config.OWNER_EMAIL;
    await post({
      ...commitments,
      action: "confirm",
      reviewed,
      protection: true,
      token: await agendaToken(),
      startsAt,
    });
    await runCron(startsAt - 12 * hour);
    await runCron(cutoff(startsAt));
    expect(capture).toHaveBeenCalledTimes(9);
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
  it("réserve les coordonnées et les essais à son propre compte", async () => {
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
    await profile({ ...save, consent: false });
    expect((await profile({ action: "test" })).status).toBe(400);
    expect((await post(book)).status).toBe(201);
    session.email = config.OWNER_EMAIL;
    expect((await post({ ...book, startsAt: next })).status).toBe(502);
    expect(await available()).toContain(next);
    await runCron(startsAt - 12 * hour);
    await runCron(next - 12 * hour);
    await runCron(cutoff(startsAt));
    await runCron(cutoff(next));
    expect(smsFetch).toHaveBeenCalledTimes(2);
    for (const [, options] of smsFetch.mock.calls)
      expect(options?.body).toContain(config.OWNER_SMS_NUMBER);
  });
});

describe("journal des textos", () => {
  const id = "3ca7bd3d-7d82-4e07-9df4-009123068320";
  const entry = {
    uuid: id,
    cli: config.TELNYX_FROM_NUMBER,
    cld: config.MJ_SMS_NUMBER,
    direction: "outbound",
    message_type: "SMS",
    status: "delivered",
    created_at: new Date(now).toISOString(),
    carrier: "Exemple",
    parts: 2,
    cost: "0.012",
    currency: "USD",
    errors: [],
    delivery_status_webhook_url: "https://example.com/private-url",
  };
  beforeEach(() => {
    session.email = config.OWNER_EMAIL;
    config.TELNYX_API_KEY = "secret-test-key";
  });
  it("refuse les visiteurs, MJ, les autres comptes et les comptes non vérifiés avant tout accès au fournisseur", async () => {
    for (const email of ["", config.MJ_EMAIL, "unknown@example.com", config.OWNER_EMAIL]) {
      session.email = email;
      session.verified = email !== config.OWNER_EMAIL;
      for (const path of ["/logs", "/logs?view=attempts", "/logs?message=" + id]) {
        const response = await app.request(path);
        expect(response.status).toBe(403);
        expect(response.headers.get("Cache-Control")).toContain("no-store");
        expect(await response.text()).not.toContain("Journal des textos");
      }
    }
    expect(smsFetch).not.toHaveBeenCalled();
  });
  it("réserve le lien du profil au compte de Yan", async () => {
    expect(await (await app.request("/profile")).json()).toMatchObject({ canViewLogs: true });
    session.email = config.MJ_EMAIL;
    expect(await (await app.request("/profile")).json()).toMatchObject({ canViewLogs: false });
  });
  it("affiche les livraisons du camping avec pagination, données techniques et numéros masqués", async () => {
    smsFetch.mockResolvedValueOnce(
      Response.json({
        data: [
          entry,
          { ...entry, cli: "+15145550199", carrier: "unrelated-source" },
          { ...entry, cld: "+15145550199", carrier: "unrelated-target" },
          { ...entry, direction: "inbound", carrier: "unrelated-inbound" },
        ],
        meta: { total_pages: 3 },
      }),
    );
    const response = await app.request("/logs?page=2&days=7");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    const body = await response.text();
    expect(body).toContain("Livré");
    expect(body).toContain("0.012 USD");
    expect(body).toContain("Exemple");
    expect(body).toContain("Plus anciens");
    expect(body).toContain("message=" + id);
    expect(body).not.toMatch(/unrelated|private-url|secret-test-key|5145550111|4185550100/);
    const [url, options] = smsFetch.mock.calls[0];
    if (typeof url !== "string") throw new Error("Expected a URL string");
    const query = new URL(url).searchParams;
    expect(query.get("page[number]")).toBe("2");
    expect(query.get("filter[date_range]")).toBe("last_7_days");
    expect(query.get("filter[cli]")).toBe(config.TELNYX_FROM_NUMBER);
    expect(options?.headers).toHaveProperty("Authorization", "Bearer secret-test-key");
  });
  it("vérifie le destinataire et l’expéditeur du SMS avant de montrer le contenu", async () => {
    const data = {
      id,
      type: "SMS",
      direction: "outbound",
      from: { phone_number: entry.cli },
      to: [{ phone_number: entry.cld, status: "delivery_failed" }],
      text: "Essai <script>oops</script>",
      errors: [{ code: "40001" }],
    };
    const path = "/logs?message=" + id;
    smsFetch.mockResolvedValueOnce(Response.json({ data }));
    const html = await (await app.request(path)).text();
    expect(html).toContain("Essai");
    expect(html).toContain("Non livré");
    expect(html).toContain("40001");
    expect(html).not.toMatch(/<script>|5145550111/);
    smsFetch.mockResolvedValueOnce(
      Response.json({ data: { ...data, from: { phone_number: "+15145550199" } } }),
    );
    expect(await (await app.request(path)).text()).not.toContain("Essai");
    smsFetch.mockResolvedValueOnce(
      Response.json({ data: { ...data, to: [{ phone_number: "+15145550199" }] } }),
    );
    expect(await (await app.request(path)).text()).not.toContain("Essai");
    expect((await app.request("/logs?message=invalid")).status).toBe(400);
    expect(smsFetch).toHaveBeenCalledTimes(3);
  });
  it("lit uniquement la boîte de simulation en développement", async () => {
    vi.stubEnv("DEV", true);
    config.ASSETS.fetch.mockResolvedValueOnce(
      Response.json([{ recipient: "MJ", time: now, text: "Avis simulé" }]),
    );
    const body = await (await app.request("/logs")).text();
    expect(body).toContain("Avis simulé");
    expect(body).toContain("Simulation locale");
    expect(smsFetch).not.toHaveBeenCalled();
  });
  it("ne révèle pas la réponse d’erreur de la requête de consultation", async () => {
    smsFetch.mockResolvedValueOnce(new Response("private info", { status: 401 }));
    const response = await app.request("/logs");
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("private info");
  });
  it("distingue les refus, les délais et les envois acceptés, puis purge les reçus après dix jours", async () => {
    smsFetch
      .mockResolvedValueOnce(
        Response.json(
          { errors: [{ code: "40300", detail: "secret-test-key " + config.OWNER_SMS_NUMBER }] },
          { status: 400 },
        ),
      )
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce(
        Response.json({
          data: { id, to: [{ status: "queued", phone_number: config.OWNER_SMS_NUMBER }] },
        }),
      );
    for (const status of [502, 502, 200])
      expect((await profile({ action: "test" })).status).toBe(status);
    const body = await (await app.request("/logs?view=attempts")).text();
    expect(body).toContain("40300");
    expect(body).toContain("Refusé");
    expect(body).toContain("Aucune réponse reçue");
    expect(body).toContain("Accepté");
    expect(body).toContain("queued");
    expect(body).not.toMatch(/secret-test-key|5815550123|Livré/);
    const saved = sqlite.prepare("SELECT response FROM sms_receipts").all();
    expect(JSON.stringify(saved)).not.toMatch(/secret-test-key|5815550123/);
    await runCron(now + 10 * 86400000);
    expect(sqlite.prepare("SELECT id FROM sms_receipts").all()).toHaveLength(0);
  });
  it("ne répète pas l’envoi si le journal est indisponible", async () => {
    sqlite.exec("DROP TABLE sms_receipts");
    expect((await profile({ action: "test" })).status).toBe(200);
    expect(smsFetch).toHaveBeenCalledTimes(1);
  });
});

describe("vidéo privée", () => {
  const playback = "8a202703-36a3-4b26-9b2c-44a78deb49a7";
  const start = { playback, event: "start" };
  const report = (body: object) => post(body, undefined, "/video");
  const log = () => app.request("/logs?view=video");
  it("refuse les visiteurs, comptes non vérifiés et tentatives d’usurpation", async () => {
    for (const who of ["", "other@example.com", config.MJ_EMAIL]) {
      session.email = who;
      session.verified = who !== config.MJ_EMAIL;
      expect((await app.request("/video")).status).toBe(403);
      expect((await report(start)).status).toBe(403);
      expect((await log()).status).toBe(403);
    }
    session.verified = true;
    expect((await report({ ...start, viewer: "Yan" })).status).toBe(400);
    expect((await post(start, "https://example.org", "/video")).status).toBe(403);
    expect((await log()).status).toBe(403);
    expect(smsFetch).not.toHaveBeenCalled();
  });
  it("réserve le fichier aux comptes connectés et ne compte pas le téléchargement", async () => {
    for (const email of [config.OWNER_EMAIL, config.MJ_EMAIL]) {
      session.email = email;
      const response = await app.request("/video");
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(response.headers.get("content-type")).toContain("video/mp4");
      const bytes = new Uint8Array(await response.arrayBuffer());
      expect(bytes.byteLength).toBeGreaterThan(1000000);
      expect(new TextDecoder().decode(bytes.slice(4, 8))).toBe("ftyp");
    }
    expect(smsFetch).not.toHaveBeenCalled();
    session.email = config.OWNER_EMAIL;
    expect(await (await log()).text()).toContain("Aucune lecture");
  });
  it("signale uniquement la première lecture de MJ à Yan, même après un rechargement", async () => {
    session.email = config.OWNER_EMAIL;
    await report(start);
    expect(smsFetch).not.toHaveBeenCalled();
    session.email = config.MJ_EMAIL;
    expect((await report(start)).status).toBe(204);
    await report(start);
    await report({ playback, event: "complete" });
    await report({ ...start, playback: crypto.randomUUID() });
    expect(smsFetch).toHaveBeenCalledTimes(1);
    const sms = JSON.parse(smsFetch.mock.calls[0][1]!.body as string);
    expect(sms.to).toBe(config.OWNER_SMS_NUMBER);
    expect(sms.text).toContain("Marie-Jade");
    session.email = config.OWNER_EMAIL;
    const page = await (await log()).text();
    expect(page.match(/<h2>Marie-Jade/g)).toHaveLength(2);
    expect(page.match(/<h2>Yan/g)).toHaveLength(1);
    expect(page.match(/>Lecture complète</g)).toHaveLength(1);
    expect(page).not.toContain(playback);
  });
  it("respecte le refus de textos de Yan", async () => {
    session.email = config.OWNER_EMAIL;
    await profile({ action: "save", consent: false, name: "Yan", photo: null });
    session.email = config.MJ_EMAIL;
    await report(start);
    expect(smsFetch).not.toHaveBeenCalled();
  });
});

describe("journal des réponses soumises", () => {
  const journalPage = () => app.request("/logs?view=bookings");
  const records = () => sqlite.prepare("SELECT * FROM booking_submissions ORDER BY id").all();
  const reply = { ...commitments, startsAt, protection: true, reviewed, action: "confirm" };

  it("exclut la consultation, les plages consultées et les liens du mauvais compte", async () => {
    await post(book);
    const wrong = await agendaToken();
    session.email = config.OWNER_EMAIL;
    const token = await agendaToken();
    await post({ action: "view", token });
    await post({ action: "alternatives", token });
    expect((await post({ ...reply, token: wrong })).status).toBe(404);
    expect(records()).toHaveLength(0);
    expect(await (await journalPage()).text()).toContain("Aucune réponse soumise");
  });

  it("distingue refus, confirmation et double envoi sans exposer les réponses", async () => {
    session.email = config.OWNER_EMAIL;
    await post(book);
    session.email = config.MJ_EMAIL;
    const token = await agendaToken();
    expect((await post({ ...reply, token, reviewed: { ...reviewed, theirs: true } })).status).toBe(
      409,
    );
    expect((await post({ ...reply, token })).status).toBe(200);
    expect((await post({ ...reply, token })).status).toBe(200);
    expect(records().map((r) => r.outcome)).toEqual(["stale", "confirmed", "unchanged"]);
    expect(records()[1]).toEqual({
      id: 2,
      submitted_at: now,
      participant: "MJ",
      action: "confirm",
      starts_at: startsAt,
      moved_to: null,
      outcome: "confirmed",
    });
    expect((await journalPage()).status).toBe(403);
    session.email = config.OWNER_EMAIL;
    const page = await journalPage();
    expect(page.headers.get("Cache-Control")).toContain("no-store");
    const text = await page.text();
    expect(text).toMatch(/Marie-Jade ·\s+Confirmation/);
    expect(text).toContain("Rendez-vous confirmé");
    expect(text).not.toContain(token);
    expect(text).not.toContain(book.note);
    await runCron(now + 10 * 86400000);
    expect(records()).toHaveLength(0);
  });

  it("enregistre uniquement la nouvelle heure acceptée par le serveur", async () => {
    await post(book);
    session.email = config.OWNER_EMAIL;
    const proposal = {
      ...commitments,
      action: "reschedule",
      protection: true,
      startsAt,
      durationMinutes,
      token: await agendaToken(),
    };
    expect((await post({ ...proposal, next: startsAt })).status).toBe(409);
    expect((await post({ ...proposal, next })).status).toBe(200);
    expect(records()).toMatchObject([
      { participant: "Yan", outcome: "unavailable", moved_to: null },
      {
        participant: "Yan",
        action: "reschedule",
        outcome: "moved",
        starts_at: startsAt,
        moved_to: next,
      },
    ]);
  });

  it("conserve la confirmation même si le journal est indisponible", async () => {
    await post(book);
    session.email = config.OWNER_EMAIL;
    sqlite.exec("DROP TABLE booking_submissions");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const result = await post({ ...reply, token: await agendaToken() });
      expect(await result.json()).toMatchObject({ status: "confirmed" });
      expect(error).toHaveBeenCalledWith({ event: "booking_submission_log_failed" });
    } finally {
      error.mockRestore();
    }
  });
});
