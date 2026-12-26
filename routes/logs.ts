import { defineHandler } from "void";
import { db, desc, gt } from "void/db";
import { env } from "void/env";
import { html, raw } from "void/html";
import { z } from "zod";
import { bookingSubmissions, smsReceipts, videoPlays } from "../db/schema";
import { ownCalendar } from "../server/booking-profiles";
import { maskedJSON, maskText, receiptLifetime } from "../server/sms-receipts";
import {
  deliveries,
  messageDetails,
  pageSize,
  TelnyxError,
  type Delivery,
} from "../server/telnyx-records";
import styles from "../server/sms-logs.css?raw";

const query = z.object({
  view: z.enum(["delivery", "attempts", "video", "bookings"]).default("delivery"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  days: z.enum(["1", "7", "30"]).default("30"),
  message: z.uuid().optional(),
});
type Options = z.infer<typeof query>;
const date = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "America/Toronto",
  dateStyle: "medium",
  timeStyle: "medium",
});
function time(value: unknown) {
  const ms = typeof value === "number" ? value : Date.parse(String(value));
  return Number.isFinite(ms) ? date.format(ms) : "—";
}
function link({ view, page, days }: Options) {
  return `/logs?view=${view}&days=${days}&page=${page}`;
}
function pager(options: Options, more: boolean) {
  const { page } = options;
  return html`<nav class="pager" aria-label="Pages">
    ${page > 1 ? html`<a href="${link({ ...options, page: page - 1 })}">← Plus récents</a>` : ""}
    <span>Page ${page}</span>
    ${more ? html`<a href="${link({ ...options, page: page + 1 })}">Plus anciens →</a>` : ""}
  </nav>`;
}
const states: Record<string, string> = {
  delivered: "Livré",
  dlr_unconfirmed: "Livraison non confirmée",
  dlr_timeout: "Accusé de réception expiré",
  gw_timeout: "Délai de la passerelle dépassé",
  gw_reject: "Refusé par la passerelle",
  sent: "Envoyé",
  queued: "En file",
  sending: "En cours d’envoi",
  sending_failed: "Échec de l’envoi",
  delivery_failed: "Non livré",
  failed: "Échec",
  delivery_unconfirmed: "Livraison non confirmée",
  expired: "Expiré",
  accepted: "Accepté",
  rejected: "Refusé",
  unknown: "État inconnu",
};
function badge(status = "unknown") {
  const label = Object.hasOwn(states, status) ? states[status] : status;
  const tone =
    status === "delivered"
      ? "success"
      : [
            "failed",
            "sending_failed",
            "delivery_failed",
            "expired",
            "rejected",
            "gw_reject",
          ].includes(status)
        ? "failure"
        : "pending";
  return html`<span class="badge ${tone}">${label}</span>`;
}
function details(payload: unknown) {
  return html`<details>
    <summary>Données Telnyx · JSON</summary>
    <pre>${maskedJSON(payload)}</pre>
  </details>`;
}
function messageLink(id: unknown, options: Options) {
  if (!z.uuid().safeParse(id).success) return "";
  return html`<a href="${link(options)}&message=${String(id)}">Consulter le SMS →</a>`;
}
function delivery(item: Delivery, name: string, options: Options) {
  return html`<article>
    <header>
      <h2>${name} <small>••• ${item.cld.slice(-4)}</small></h2>
      ${badge(item.status ?? "unknown")}
    </header>
    <dl>
      <div>
        <dt>Création</dt>
        <dd>${time(item.created_at)}</dd>
      </div>
      <div>
        <dt>Envoi</dt>
        <dd>${time(item.sent_at)}</dd>
      </div>
      <div>
        <dt>Fin du traitement</dt>
        <dd>${time(item.completed_at)}</dd>
      </div>
      <div>
        <dt>Opérateur</dt>
        <dd>${String(item.carrier ?? "—")}</dd>
      </div>
      <div>
        <dt>Segments</dt>
        <dd>${String(item.parts ?? "—")}</dd>
      </div>
      <div>
        <dt>Coût</dt>
        <dd>${String(item.cost ?? "—")} ${String(item.currency ?? "")}</dd>
      </div>
    </dl>
    ${Array.isArray(item.errors) && item.errors.length ? html`<p class="errors">Erreurs · ${maskedJSON(item.errors)}</p>` : ""}
    <footer>
      <code>${item.uuid}</code
      >${Date.parse(item.created_at) > Date.now() - receiptLifetime ? messageLink(item.uuid, options) : ""}
    </footer>
    ${details(item)}
  </article>`;
}

async function content(options: Options) {
  const { page, days, message, view } = options;
  if (view === "bookings") {
    const outcomes = {
      confirmed: "Rendez-vous confirmé",
      waiting: "Réponse reçue · en attente de l’autre personne",
      moved: "Nouvelle heure proposée",
      unchanged: "Déjà confirmé",
      stale: "Refusée · invitation modifiée",
      unavailable: "Refusée · plage indisponible",
      closed: "Refusée · réponse non permise",
    };
    const rows = await db
      .select()
      .from(bookingSubmissions)
      .where(gt(bookingSubmissions.submittedAt, Date.now() - receiptLifetime))
      .orderBy(desc(bookingSubmissions.submittedAt), desc(bookingSubmissions.id))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize);
    return html`<p>Confirmations et changements d’heure soumis au cours des 10 derniers jours.</p>
      ${
        rows.length
          ? rows.slice(0, pageSize).map(
              (row) =>
                html`<article>
                  <header>
                    <h2>
                      ${row.participant === "MJ" ? "Marie-Jade" : "Yan"} ·
                      ${row.action === "confirm" ? "Confirmation" : "Changement d’heure"}
                    </h2>
                    <small>${time(row.submittedAt)}</small>
                  </header>
                  <p>${time(row.startsAt)}${row.movedTo ? html` → ${time(row.movedTo)}` : ""}</p>
                  <strong>${outcomes[row.outcome]}</strong>
                </article>`,
            )
          : html`<p class="empty">Aucune réponse soumise.</p>`
      }
      ${pager(options, rows.length > pageSize)}`;
  }
  if (view === "video") {
    const rows = await db
      .select()
      .from(videoPlays)
      .orderBy(desc(videoPlays.startedAt))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize);
    return html`<p>
        « Suspendu jusqu’à nouvel ordre » · Une lecture par ouverture de page. La vidéo démarre
        automatiquement. Une lecture ne prouve pas que la personne a regardé l’écran.
      </p>
      ${
        rows.length
          ? rows.slice(0, pageSize).map(
              (row) =>
                html`<article>
                  <header>
                    <h2>${row.viewer === "MJ" ? "Marie-Jade" : "Yan"}</h2>
                    <span class="badge ${row.completedAt ? "success" : "pending"}"
                      >${row.completedAt ? "Lecture complète" : "Lecture démarrée"}</span
                    >
                  </header>
                  <p>Début · ${time(row.startedAt)}</p>
                  ${row.completedAt ? html`<p>Première lecture complète · ${time(row.completedAt)}</p>` : ""}
                </article>`,
            )
          : html`<p class="empty">Aucune lecture enregistrée.</p>`
      }
      ${pager(options, rows.length > pageSize)}`;
  }
  if (message) {
    const result = await messageDetails(message);
    if (!result) return html`<p>Ce message n’est pas disponible.</p>`;
    const { name, data } = result;
    return html`<article>
      <header>
        <h2>SMS à ${name}</h2>
        ${badge(data.to[0].status ?? "unknown")}
      </header>
      <p class="body">${data.text ? maskText(data.text) : "Contenu indisponible"}</p>
      <p>${time(data.sent_at)} · <code>${message}</code></p>
      ${details(data)}
    </article>`;
  }
  if (view === "attempts") {
    const rows = await db
      .select()
      .from(smsReceipts)
      .where(gt(smsReceipts.attemptedAt, Date.now() - receiptLifetime))
      .orderBy(desc(smsReceipts.id))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize);
    return html`<p>
        Réponses initiales des 10 derniers jours. Un envoi accepté peut encore échouer.
      </p>
      ${
        rows.length
          ? rows.slice(0, pageSize).map((row) => {
              const { statusCode: code } = row;
              const id = z.object({ data: z.object({ id: z.string() }) }).safeParse(row.response);
              return html`<article>
                <header>
                  <h2>${row.recipient} · ${row.title}</h2>
                  ${badge(!code ? "unknown" : code >= 200 && code < 300 ? "accepted" : "rejected")}
                </header>
                <footer>
                  <span
                    >${time(row.attemptedAt)} ·
                    ${code ? "HTTP " + code : "Aucune réponse reçue"}</span
                  >
                  ${id.success ? messageLink(id.data.data.id, options) : ""}
                </footer>
                ${row.response ? details(row.response) : ""}
              </article>`;
            })
          : html`<p class="empty">Aucun envoi enregistré pour cette période.</p>`
      }
      ${pager(options, rows.length > pageSize)}`;
  }
  if (import.meta.env.DEV) {
    const response = await (env.ASSETS as Fetcher).fetch("http://localhost/__dev/sms", {
      headers: { "X-SMS-Inbox": "list" },
    });
    const messages = z
      .array(
        z.object({
          recipient: z.string(),
          time: z.number(),
          text: z.string(),
        }),
      )
      .parse(await response.json());
    return html`<p>Simulation locale · Aucun SMS envoyé à Telnyx.</p>
      ${
        messages.length
          ? messages.map(
              (item) =>
                html`<article>
                  <header>
                    <h2>${item.recipient}</h2>
                    <span>${time(item.time)}</span>
                  </header>
                  <p class="body">${maskText(item.text)}</p>
                </article>`,
            )
          : html`<p class="empty">Aucun texto simulé.</p>`
      }`;
  }
  const { rows, hasMore } = await deliveries(page, Number(days));
  return html`<nav aria-label="Période">
      ${(["1", "7", "30"] as const).map((n) => html`<a aria-current="${String(n === days)}" href="${link({ ...options, days: n, page: 1 })}">${n === "1" ? "1 jour" : n + " jours"}</a>`)}
    </nav>
    <p>
      État des SMS sortants selon Telnyx. Le contenu des messages est consultable pendant 10 jours
      lorsque Telnyx le fournit.
    </p>
    ${rows.length ? rows.map(({ item, name }) => delivery(item, name, options)) : html`<p class="empty">Aucun SMS du camping sur cette page.</p>`}
    ${pager(options, hasMore)}`;
}

export const GET = defineHandler(async (c) => {
  c.header("Cache-Control", "private, no-store");
  c.header("Referrer-Policy", "no-referrer");
  c.header("X-Robots-Tag", "noindex, nofollow");
  c.header(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
  if (ownCalendar() !== "Yan")
    return c.html(
      '<!doctype html><html lang="fr-CA"><meta charset="utf-8"><title>Accès réservé</title><p>Accès réservé au propriétaire. <a href="/">Retour au camping</a></p></html>',
      403,
    );
  const params = query.safeParse(c.req.query());
  if (!params.success) return c.text("Paramètres invalides.", 400);
  const options = params.data;
  const heading =
    options.view === "bookings"
      ? "Réponses aux invitations"
      : options.view === "video"
        ? "Lectures de la vidéo"
        : "Journal des textos";
  let body;
  try {
    body = await content(options);
  } catch (error) {
    c.status(502);
    body = html`<p class="empty">
      ${error instanceof TelnyxError ? error.message : "Le journal est momentanément indisponible."}
    </p>`;
  }
  return c.html(
    await html`<!doctype html>
      <html lang="fr-CA">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>${heading} · Le camping à MJ</title>
          <style>${raw(styles)}</style>
        </head>
        <body>
          <main>
            <header><a href="/">← Le camping à MJ</a><span>Yan · Heure du Québec</span></header>
            <h1>${heading}</h1>
            <header>
              <nav aria-label="Journal">
                <a href="/logs" aria-current="${String(options.view === "delivery")}">Livraison</a>
                <a href="/logs?view=attempts" aria-current="${String(options.view === "attempts")}"
                  >Envois</a
                >
                <a href="/logs?view=video" aria-current="${String(options.view === "video")}"
                  >Vidéo</a
                >
                <a href="/logs?view=bookings" aria-current="${String(options.view === "bookings")}"
                  >Rendez-vous</a
                >
              </nav>
              <a href="">Actualiser ↻</a>
            </header>
            ${options.message ? html`<p><a href="${link(options)}">← Retour à la liste</a></p>` : ""}
            ${body}
          </main>
        </body>
      </html>`,
  );
});
