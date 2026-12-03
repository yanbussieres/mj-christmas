import type { RateLimit } from "@cloudflare/workers-types";
import type { CloudBindings } from "void";
import { getUser } from "void/auth";
import { db } from "void/db";
import { sendEmail } from "void/email";
import { env } from "void/env";
import { isAllowedEmail } from "../server/auth-policy";
import { sudokuProgress, restaurantRequests } from "../db/schema";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getSudoku } from "sudoku-gen";
import { z } from "zod";

export type AppBindings = CloudBindings;

const difficultySchema = z.enum(["easy", "medium"]);
export const valuesSchema = z
  .string()
  .length(81)
  .refine(
    (value) => value.split("").every((character) => "-123456789".includes(character)),
    "La grille doit contenir seulement des chiffres de 1 à 9 et des cases vides.",
  );
const saveSchema = z.object({ values: valuesSchema, revision: z.number().int().min(0) });
const checkSchema = z.object({ values: valuesSchema });
export const restaurantSchema = z
  .object({
    requestId: z.uuid(),
    name: z.string().trim().min(1).max(80),
    date: z.iso.date(),
    time: z.iso.time({ precision: -1 }),
    message: z.string().trim().max(1500).default(""),
  })
  .strict();

export function quebecDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function restaurantDateAllowed(date: string, now = new Date()) {
  if (!z.iso.date().safeParse(date).success) return false;
  const today = quebecDate(now);
  const latest = `${Number(today.slice(0, 4)) + 2}${today.slice(4)}`;
  return date >= today && date <= latest;
}

export function preservesClues(puzzle: string, values: string) {
  return puzzle.split("").every((clue, index) => clue === "-" || values[index] === clue);
}

export function checkProgress(solution: string, values: string) {
  const incorrect: number[] = [];
  let remaining = 0;
  values.split("").forEach((value, index) => {
    if (value === "-") remaining++;
    else if (value !== solution[index]) incorrect.push(index);
  });
  return { incorrect, remaining, complete: incorrect.length === 0 && remaining === 0 };
}

export function restaurantEmail(data: z.infer<typeof restaurantSchema>) {
  const humanDate = new Intl.DateTimeFormat("fr-CA", {
    timeZone: "America/Toronto",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(`${data.date}T12:00:00-05:00`));
  return {
    subject: `Noël du campeur : demande chez Saison le ${data.date}`,
    text: [
      "Salut Yan!",
      "",
      `${data.name} aimerait aller chez Saison le ${humanDate} à ${data.time} (heure de Québec).`,
      "",
      data.message ? `Son message : ${data.message}` : "Aucun message supplémentaire.",
      "",
      "C’est une demande de date, pas une réservation confirmée.",
      "Tu t’occupes de la réservation et du paiement : aucun paiement n’est demandé à MJ sur le site.",
      "Réserver chez Saison : https://booking.libroreserve.com/3ac4e26121c2ae/QC017480123999/seat",
      "",
      `Référence de la demande : ${data.requestId}`,
      "Le camping à MJ · https://camping.christmas",
    ].join("\n"),
  };
}

const app = new Hono<{ Bindings: AppBindings }>();
app.use("/api/*", async (context, next) => {
  const user = getUser();
  if (!user)
    return context.json({ error: "Connecte-toi pour retrouver tes cadeaux et tes sudokus." }, 401);
  if (!isAllowedEmail(user.email, env))
    return context.json({ error: "Ce site est réservé à MJ et Yan." }, 403);
  await next();
});
app.use("/api/*", async (context, next) => {
  context.header("Cache-Control", "no-store");
  if (context.req.method !== "GET") {
    const origin = context.req.header("Origin");
    if (origin && origin !== new URL(context.req.url).origin) {
      return context.json({ error: "Cette demande doit venir du site du camping." }, 403);
    }
    if (!context.req.header("Content-Type")?.toLowerCase().startsWith("application/json")) {
      return context.json({ error: "La demande doit être envoyée en JSON." }, 415);
    }
  }
  await next();
});
app.use(
  "/api/*",
  bodyLimit({
    maxSize: 8192,
    onError: (context) => context.json({ error: "La demande est trop longue." }, 413),
  }),
);

app.get("/api/health", (context) => context.json({ ok: true }));

app.post("/api/restaurant-request", async (context) => {
  const parsed = restaurantSchema.safeParse(await context.req.json().catch(() => null));
  if (!parsed.success || !restaurantDateAllowed(parsed.data.date)) {
    return context.json(
      {
        error:
          "Vérifie ton nom, la date et l’heure. Choisis une date entre aujourd’hui et dans deux ans.",
      },
      400,
    );
  }
  const data = parsed.data;
  const payload = JSON.stringify(data);
  const existing = await db
    .select()
    .from(restaurantRequests)
    .where(eq(restaurantRequests.requestId, data.requestId))
    .get();
  if (existing) {
    if (existing.payload !== payload)
      return context.json(
        { error: "Cette référence correspond à une autre demande. Recharge le formulaire." },
        409,
      );
    if (existing.status === "sent")
      return context.json({
        status: "sent",
        requestId: data.requestId,
        message: "Ta demande a déjà été transmise à Yan. Il s’occupe de la suite!",
      });
    return context.json(
      {
        status: existing.status,
        requestId: data.requestId,
        error:
          "Ta demande est enregistrée, mais l’envoi du courriel n’est pas encore confirmé. Parles-en à Yan avant d’en envoyer une autre.",
      },
      202,
    );
  }
  const rate = await (context.env.RATE_LIMITER as RateLimit).limit({
    key: `restaurant:${context.req.header("CF-Connecting-IP") ?? "local"}`,
  });
  if (!rate.success)
    return context.json(
      { error: "Quelques demandes sont déjà parties. Attends une minute avant de réessayer." },
      429,
    );
  const now = new Date().toISOString();
  const claimed = await db
    .insert(restaurantRequests)
    .values({
      requestId: data.requestId,
      payload,
      status: "sending",
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning({ requestId: restaurantRequests.requestId });
  if (claimed.length === 0)
    return context.json(
      {
        status: "sending",
        requestId: data.requestId,
        message: "Cette demande est déjà en cours d’envoi.",
      },
      202,
    );

  let providerMessageId: string;
  try {
    const email = restaurantEmail(data);
    const result = await sendEmail({ to: z.email().parse(env.OWNER_EMAIL), ...email });
    if (!result.ok) throw new Error("EmailSubmissionUnconfirmed");
    providerMessageId = result.ids[0]?.messageId ?? "accepted";
  } catch (error) {
    // An exception cannot prove that the provider rejected a send. Keep the claim
    // instead of retrying automatically and risking duplicate notifications.
    await db
      .update(restaurantRequests)
      .set({ status: "delivery_unknown", updatedAt: new Date().toISOString() })
      .where(eq(restaurantRequests.requestId, data.requestId));
    console.error(
      JSON.stringify({
        event: "restaurant_email_unconfirmed",
        requestId: data.requestId,
        error: error instanceof Error ? error.name : "UnknownError",
      }),
    );
    return context.json(
      {
        status: "delivery_unknown",
        requestId: data.requestId,
        error:
          "Ta demande est enregistrée, mais le courriel n’a pas pu être confirmé. Parles-en à Yan; tu n’as rien à payer ici.",
      },
      502,
    );
  }
  await db
    .update(restaurantRequests)
    .set({ status: "sent", providerMessageId, updatedAt: new Date().toISOString() })
    .where(eq(restaurantRequests.requestId, data.requestId));
  return context.json(
    {
      status: "sent",
      requestId: data.requestId,
      message: "Ta demande a été transmise à Yan. Il s’occupe de la réservation et du paiement!",
    },
    201,
  );
});

const sudoku = new Hono<{
  Bindings: AppBindings;
  Variables: { visitorId: string; difficulty: z.infer<typeof difficultySchema> };
}>();
sudoku.use("/:difficulty/*", async (context, next) => {
  const user = getUser();
  const difficulty = difficultySchema.safeParse(context.req.param("difficulty"));
  if (!user || !difficulty.success)
    return context.json({ error: "La grille ou l’identifiant du navigateur est invalide." }, 400);
  context.set("visitorId", user.id);
  context.set("difficulty", difficulty.data);
  await next();
});
sudoku.get("/:difficulty", async (context) => {
  const visitorId = context.get("visitorId");
  const difficulty = context.get("difficulty");
  const where = and(
    eq(sudokuProgress.visitorId, visitorId),
    eq(sudokuProgress.difficulty, difficulty),
  );
  let row = await db.select().from(sudokuProgress).where(where).get();
  if (!row) {
    const generated = getSudoku(difficulty);
    await db
      .insert(sudokuProgress)
      .values({
        visitorId,
        difficulty,
        puzzle: generated.puzzle,
        solution: generated.solution,
        progress: generated.puzzle,
        updatedAt: new Date().toISOString(),
      })
      .onConflictDoNothing();
    row = await db.select().from(sudokuProgress).where(where).get();
  }
  if (!row) throw new Error("SudokuCreateFailed");
  return context.json({
    difficulty,
    puzzle: row.puzzle,
    values: row.progress,
    revision: row.revision,
  });
});
sudoku.put("/:difficulty", async (context) => {
  const parsed = saveSchema.safeParse(await context.req.json().catch(() => null));
  if (!parsed.success) return context.json({ error: "La grille envoyée est invalide." }, 400);
  const { values, revision } = parsed.data;
  const where = and(
    eq(sudokuProgress.visitorId, context.get("visitorId")),
    eq(sudokuProgress.difficulty, context.get("difficulty")),
  );
  const row = await db.select().from(sudokuProgress).where(where).get();
  if (!row) return context.json({ error: "Ouvre la grille avant de la sauvegarder." }, 404);
  if (!preservesClues(row.puzzle, values))
    return context.json(
      { error: "Les chiffres donnés dans la grille ne peuvent pas être modifiés." },
      400,
    );
  const updated = await db
    .update(sudokuProgress)
    .set({ progress: values, revision: revision + 1, updatedAt: new Date().toISOString() })
    .where(and(where, eq(sudokuProgress.revision, revision)))
    .returning();
  if (updated.length === 0) {
    const latest = await db.select().from(sudokuProgress).where(where).get();
    return context.json(
      {
        error:
          "Cette grille a été modifiée dans un autre onglet. La version sauvegardée a été récupérée.",
        puzzle: latest!.puzzle,
        values: latest!.progress,
        revision: latest!.revision,
      },
      409,
    );
  }
  return context.json({ values, revision: revision + 1 });
});
sudoku.post("/:difficulty/check", async (context) => {
  const parsed = checkSchema.safeParse(await context.req.json().catch(() => null));
  if (!parsed.success) return context.json({ error: "La grille envoyée est invalide." }, 400);
  const row = await db
    .select()
    .from(sudokuProgress)
    .where(
      and(
        eq(sudokuProgress.visitorId, context.get("visitorId")),
        eq(sudokuProgress.difficulty, context.get("difficulty")),
      ),
    )
    .get();
  if (!row) return context.json({ error: "Ouvre la grille avant de la vérifier." }, 404);
  if (!preservesClues(row.puzzle, parsed.data.values))
    return context.json(
      { error: "Les chiffres donnés dans la grille ne peuvent pas être modifiés." },
      400,
    );
  return context.json(checkProgress(row.solution, parsed.data.values));
});
app.route("/api/sudoku", sudoku);
app.all("/api/*", (context) => context.json({ error: "Cette page n’existe pas." }, 404));

app.onError((error, context) => {
  console.error(JSON.stringify({ event: "api_error", path: context.req.path, error: error.name }));
  return context.json({ error: "Un petit pépin est survenu. Réessaie dans un moment." }, 500);
});
export default app;
