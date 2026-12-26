import {
  bookingPath,
  appointmentRange,
  durations,
  durationLabel,
  localDate,
  reminderTime,
  schedule,
  type AgendaEntry,
  type Appointment,
  type Availability,
} from "../shared/booking";
import "./booking.css";

const format = (options: Intl.DateTimeFormatOptions) => {
  const fmt = new Intl.DateTimeFormat("fr-CA", { timeZone: schedule.timeZone, ...options });
  return (time: number) => fmt.format(time);
};
const monthLabel = format({ month: "long", year: "numeric" });
const shortDate = format({ day: "numeric", month: "short" });
const dayLabel = format({ weekday: "long", day: "numeric", month: "long" });
const timeLabel = format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const timeWithZone = format({
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZoneName: "short",
});
const slotLabel = (time: number) =>
  timeLabel(time) === timeLabel(time - 3600000) || timeLabel(time) === timeLabel(time + 3600000)
    ? timeWithZone(time)
    : timeLabel(time);
const statusLabels = {
  confirmed: "Rendez-vous confirmé",
  waiting: "En attente de réponse",
  respond: "À toi de répondre",
  ongoing: "Rendez-vous en cours",
  unconfirmed: "Rendez-vous non confirmé",
};
const policy = `<strong>Une fois confirmé, le rendez-vous est définitif.</strong> Si l’heure ne convient pas, la personne invitée doit en proposer une autre.`;
const bookingQuestions = `
  <fieldset class="bk-commitments">
    <legend>Mes engagements</legend>
    <p>Coche les deux cases pour continuer.</p>
    <label class="bk-check"><input type="checkbox" name="noPersonalQuestions" required autocomplete="off">
      Je m’engage à ne pas poser de questions à l’autre personne sur sa vie personnelle.</label>
    <label class="bk-check"><input type="checkbox" name="noPersonalDetails" required autocomplete="off">
      Je m’engage à ne pas dévoiler de détails sur ma vie personnelle.</label>
  </fieldset>
  <fieldset class="bk-protection" aria-describedby="bk-context bk-privacy" hidden disabled>
    <legend>Faut-il prévoir l’utilisation d’un condom?</legend>
    <ul id="bk-context">
      <li><strong>Nécessaire</strong> s’il y a eu pénétration sans condom avec un autre partenaire.</li>
      <li>L’amour oral est exclu. <em>(Attention aux moustaches!)</em></li>
    </ul>
    <div>${["Oui", "Non"].map((label) => `<label><input type="radio" name="protection" value="${label}" required autocomplete="off">${label}</label>`).join("")}</div>
    <small id="bk-privacy">Seuls Yan et Marie-Jade voient cette réponse. Les deux choix permettent de confirmer le rendez-vous.</small>
  </fieldset>`;
const answerLabel = (answer: boolean | null) =>
  answer === null ? "En attente" : answer ? "Oui" : "Non";
const warning = "Un courriel n’a pas pu être envoyé. Communique avec l’autre personne.";
function combinedAnswer(mine: boolean | null, theirs: boolean | null) {
  if (mine || theirs) return "Oui";
  return mine === false && theirs === false ? "Non" : "";
}
function answerComparison({ mine, theirs }: Appointment["protection"]) {
  return `<div class="bk-answers bk-comparison" aria-live="polite">
    <strong>Faut-il prévoir l’utilisation d’un condom?</strong>
    <div><span data-other></span><b>${answerLabel(theirs)}</b></div>
    <div>Toi<b data-mine>${answerLabel(mine)}</b></div>
    <strong class="bk-result">${combinedAnswer(mine, theirs)}</strong>
  </div>`;
}
const smsWarning = "Le rendez-vous est enregistré, mais l’envoi du texto n’a pas pu être confirmé.";
const emptyForm = () => ({ note: "", reminder: true });
const back = '<button class="bk-link" data-back>← Retour</button>';

async function request<T>(signal: AbortSignal, body?: object): Promise<T> {
  const response = await fetch(
    "/api/bookings",
    body
      ? {
          signal,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { signal },
  );
  const result = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  signal.throwIfAborted();
  if (!response.ok || !result)
    throw new Error(result?.error || "Le calendrier est indisponible. Réessaie dans un instant.");
  return result;
}

export function isBookingRoute() {
  return location.pathname === bookingPath || location.pathname === bookingPath + "/";
}

export function setupBooking() {
  const homeTitle = document.title;
  const home = document.querySelector<HTMLElement>("#home-page")!;
  const calendar = document.querySelector<HTMLElement>("#contenu .booking")!;
  const headerLink = document.querySelector<HTMLAnchorElement>(".site-header [data-booking]")!;
  calendar.innerHTML = `
    <header><a class="bk-link" href="/">← Accueil</a>
    <h1 id="bk-title" tabindex="-1"></h1>
    <p>Heure du Québec</p></header>
    <div class="bk-body"></div><p class="bk-message" role="status"></p>`;
  const inside = <T extends HTMLElement = HTMLButtonElement>(selector: string) =>
    calendar.querySelector<T>(selector)!;
  const body = inside<HTMLDivElement>(".bk-body");
  const message = inside<HTMLParagraphElement>(".bk-message");
  const title = inside<HTMLHeadingElement>("#bk-title");
  let account: string | undefined;
  let token = "";
  let agenda: AgendaEntry[] = [];
  let appointment: Appointment | undefined;
  let draft = emptyForm();
  let pending: AbortController | undefined;

  function page(heading: string, html: string) {
    title.textContent = heading;
    body.innerHTML = html;
    message.textContent = "";
    if (calendar.getBoundingClientRect().top < 0) calendar.scrollIntoView({ behavior: "instant" });
    title.focus({ preventScroll: true });
  }

  async function run(operation: (signal: AbortSignal) => Promise<void>) {
    if (pending) return;
    const controller = new AbortController();
    pending = controller;
    body.inert = true;
    message.textContent = "Un instant…";
    try {
      await operation(controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      message.textContent =
        error instanceof TypeError ? "Vérifie ta connexion et réessaie." : (error as Error).message;
      message.scrollIntoView({ block: "nearest" });
    } finally {
      if (pending === controller) {
        pending = undefined;
        body.inert = false;
      }
    }
  }
  function dismiss() {
    pending?.abort();
    pending = undefined;
    body.inert = false;
    calendar.hidden = true;
    home.hidden = false;
    headerLink.removeAttribute("aria-current");
    document.title = homeTitle;
    title.textContent = message.textContent = "";
    body.replaceChildren();
    token = "";
    agenda = [];
    draft = emptyForm();
    appointment = undefined;
  }

  function readAnswers() {
    const noPersonalQuestions = inside<HTMLInputElement>('[name="noPersonalQuestions"]').checked;
    const noPersonalDetails = inside<HTMLInputElement>('[name="noPersonalDetails"]').checked;
    const answer = calendar.querySelector<HTMLInputElement>('[name="protection"]:checked');
    if (!noPersonalQuestions || !noPersonalDetails || !answer) return;
    return { noPersonalQuestions, noPersonalDetails, protection: answer.value === "Oui" };
  }

  function setupQuestions() {
    const commitments = inside<HTMLFieldSetElement>(".bk-commitments");
    const question = inside<HTMLFieldSetElement>(".bk-protection");
    const next = inside<HTMLDivElement>("[data-followup]");
    commitments.onchange = () => {
      const ready = !commitments.querySelector("input:invalid");
      question.hidden = question.disabled = !ready;
      if (ready) {
        question.scrollIntoView({ block: "nearest" });
      } else {
        question.querySelectorAll("input").forEach((radio) => (radio.checked = false));
        next.hidden = true;
      }
    };
    question.onchange = () => {
      const answers = readAnswers();
      if (!answers) return;
      if (appointment) {
        inside("[data-mine]").textContent = answerLabel(answers.protection);
        inside(".bk-result").textContent = combinedAnswer(
          answers.protection,
          appointment.protection.theirs,
        );
      }
      next.hidden = false;
      next.scrollIntoView({ block: appointment ? "start" : "nearest" });
    };
  }

  function appointmentNavigation(info: Appointment) {
    const entry = agenda.find((item) => item.token === token);
    if (entry) {
      const { startsAt, durationMinutes, status } = info;
      Object.assign(entry, { startsAt, durationMinutes, status });
      agenda.sort((a, b) => a.startsAt - b.startsAt);
    }
    const nav = document.createElement("div");
    nav.className = "bk-agenda";
    if (agenda.length > 1) {
      const select = document.createElement("select");
      select.setAttribute("aria-label", "Choisir un rendez-vous");
      for (const item of agenda) {
        select.add(
          new Option(
            `${shortDate(item.startsAt)} à ${slotLabel(item.startsAt)} · ${statusLabels[item.status]}`,
          ),
        );
      }
      select.selectedIndex = agenda.findIndex((item) => item.token === token);
      select.onchange = () => open(agenda[select.selectedIndex].token);
      nav.appendChild(select);
    }
    const create = document.createElement("button");
    create.className = "bk-link";
    create.textContent = "Prendre un autre rendez-vous";
    create.onclick = () => {
      void run(async (signal) => {
        const data = await request<Availability>(signal);
        token = "";
        appointment = undefined;
        calendarPage(data);
      });
    };
    nav.appendChild(create);
    const questionsFirst = info.status === "respond" && agenda.length === 1;
    body.insertBefore(nav, questionsFirst ? null : body.firstChild);
  }

  function manage(info: Appointment) {
    appointment = info;
    const confirmed = info.status === "confirmed" || info.status === "ongoing";
    const range = appointmentRange(info.startsAt, info.durationMinutes);
    const summary = `<h3></h3><strong>${range}</strong>${info.note ? "<p class='bk-note'></p>" : ""}`;
    function fillSummary() {
      inside("h3").textContent = "Avec " + info.withName;
      if (info.note) inside(".bk-note").textContent = info.note;
      const other = calendar.querySelector("[data-other]");
      if (other) other.textContent = info.withName;
    }
    if (info.status === "respond") {
      page(
        statusLabels.respond,
        `
        <div class="bk-reply">
          ${bookingQuestions}
          <div data-followup hidden>
            <div class="bk-summary">
              ${answerComparison(info.protection)}
              ${summary}
              <div class="bk-review" data-decision>
                <h2>Est-ce que cette plage te convient?</h2>
                <small>Une fois confirmé, le rendez-vous ne pourra plus être déplacé.</small>
                <button class="bk-primary" data-confirm>Oui, confirmer définitivement</button>
                <button class="bk-outline" data-move>Non, proposer une autre heure</button>
                <small>La plage reste réservée jusqu’à ta nouvelle proposition.</small>
              </div>
            </div>
            <section data-alternatives hidden>
              <div class="bk-controls">${back}<strong>Proposer une autre heure</strong></div>
              <div class="bk-availability"></div>
            </section>
          </div>
        </div>`,
      );
      setupQuestions();
      inside("[data-confirm]").onclick = () => change();
      // Keep the answers in this invitation's form only, including while browsing alternatives.
      const decision = inside<HTMLDivElement>("[data-decision]");
      const alternatives = inside<HTMLElement>("[data-alternatives]");
      inside("[data-move]").onclick = () => {
        void run(async (signal) => {
          const data = await request<Availability>(signal, { action: "alternatives", token });
          decision.hidden = true;
          alternatives.hidden = false;
          showCalendar(data);
          alternatives.scrollIntoView({ block: "start" });
        });
      };
      inside("[data-back]").onclick = () => {
        alternatives.hidden = true;
        decision.hidden = false;
        inside("[data-move]").focus({ preventScroll: true });
        decision.scrollIntoView({ block: "nearest" });
      };
    } else {
      page(
        statusLabels[info.status],
        `
        <div class="bk-summary">${summary}
          <p>${confirmed ? "Ce rendez-vous est définitif. L’heure et la durée sont fixes." : info.status === "unconfirmed" ? "L’heure de début est passée sans confirmation." : "La plage est réservée en attendant une réponse."}</p>
          ${confirmed && info.protection.mine === null ? "" : answerComparison(info.protection)}
          <a class="button green" href="/">Retour à l’accueil</a>
        </div>`,
      );
    }
    fillSummary();
    appointmentNavigation(info);
    if (info.notified === false) message.textContent = warning;
    else if (info.smsOk === false) message.textContent = smsWarning;
  }

  function change(proposal?: { next: number; durationMinutes: number }) {
    const answers = readAnswers();
    if (!answers) return;
    void run(async (signal) => {
      const updated = await request<Appointment>(signal, {
        token,
        startsAt: appointment!.startsAt,
        ...answers,
        ...(proposal
          ? { action: "reschedule", ...proposal }
          : {
              action: "confirm",
              reviewed: {
                durationMinutes: appointment!.durationMinutes,
                theirs: appointment!.protection.theirs,
              },
            }),
      });
      manage(updated);
    });
  }

  function calendarPage(data: Availability) {
    const controls =
      (agenda.length ? `<a class="bk-link" href="${bookingPath}">← Mes rendez-vous</a>` : "") +
      "<strong>Invitation privée pour <span data-invitee></span></strong>";
    page(
      "On se voit quand?",
      `
      <div class="bk-controls">${controls}</div>
      <div class="bk-availability"></div>
      <p class="bk-policy">${policy}</p>`,
    );
    showCalendar(data);
    const target = inside("[data-invitee]");
    target.textContent = data.invitee.name;
    if (data.invitee.photo) {
      const image = new Image();
      image.src = data.invitee.photo;
      image.alt = "";
      target.insertBefore(image, target.firstChild);
    }
  }

  function showCalendar(data: Availability, index = 0) {
    message.textContent = "";
    const availability = inside<HTMLDivElement>(".bk-availability");
    const months = [...new Set(data.slots.map((slot) => monthLabel(slot.startsAt)))];
    const month = months[index];
    if (!month) {
      availability.textContent = "Aucune plage disponible pour le moment.";
      return;
    }

    const days = new Map<number, Availability["slots"]>();
    const monthSlots = data.slots.filter((slot) => monthLabel(slot.startsAt) === month);
    for (const slot of monthSlots) {
      const key = localDate(slot.startsAt).getDate();
      if (!days.has(key)) days.set(key, []);
      days.get(key)!.push(slot);
    }
    const day = localDate(monthSlots[0].startsAt);
    const first = new Date(Date.UTC(day.getFullYear(), day.getMonth(), 1));
    const count = new Date(Date.UTC(day.getFullYear(), day.getMonth() + 1, 0)).getUTCDate();
    availability.innerHTML = `<div class="bk-columns">
      <section aria-label="Date du rendez-vous">
        <div class="bk-month"><button aria-label="Mois précédent" data-step="-1" ${index === 0 ? "disabled" : ""}>‹</button>
        <h3>${month}</h3><button aria-label="Mois suivant" data-step="1" ${index === months.length - 1 ? "disabled" : ""}>›</button></div>
        <div class="bk-grid">${["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((label) => `<small>${label}</small>`).join("")}
        ${"<span></span>".repeat((first.getUTCDay() + 6) % 7)}
        ${Array.from({ length: count }, (_, i) => {
          const slot = days.get(i + 1)?.[0];
          return slot
            ? `<button data-day="${slot.startsAt}" aria-label="${dayLabel(slot.startsAt)}" aria-pressed="false">${i + 1}</button>`
            : `<span>${i + 1}</span>`;
        }).join("")}</div>
      </section>
      <section class="bk-hours"><h3>Choisis une date</h3><p>Tu pourras ensuite choisir la durée et l’heure de début.</p></section>
      </div>
      <div id="bk-selection"></div>`;
    calendar.querySelectorAll<HTMLButtonElement>("[data-step]").forEach((button) => {
      button.onclick = () => {
        showCalendar(data, index + Number(button.dataset.step));
        inside("[data-day]").focus({ preventScroll: true });
      };
    });
    calendar.querySelectorAll<HTMLButtonElement>("[data-day]").forEach((button) => {
      button.onclick = () => {
        if (button.getAttribute("aria-pressed") === "true") return;
        calendar
          .querySelector('[data-day][aria-pressed="true"]')
          ?.setAttribute("aria-pressed", "false");
        button.setAttribute("aria-pressed", "true");
        const dayNumber = localDate(Number(button.dataset.day)).getDate();
        showDurations(data, days.get(dayNumber)!);
      };
    });
  }

  function showDurations(data: Availability, slots: Availability["slots"]) {
    const longest = Math.max(...slots.map((slot) => slot.maxMinutes));
    const hours = inside<HTMLElement>(".bk-hours");
    message.textContent = "";
    inside<HTMLDivElement>("#bk-selection").replaceChildren();
    hours.innerHTML = `<h3>${dayLabel(slots[0].startsAt)}</h3>
          <label class="bk-duration">Durée
            <select name="durationMinutes" required>
              <option value="" disabled selected>Choisir…</option>
              ${durations
                .filter((minutes) => minutes <= longest)
                .map((minutes) => `<option value="${minutes}">${durationLabel(minutes)}</option>`)
                .join("")}
            </select>
          </label>
          <div role="group" aria-label="Heure de début"></div>`;
    const duration = hours.querySelector("select")!;
    duration.onchange = () => showTimes(data, slots, Number(duration.value));
    duration.focus({ preventScroll: true });
    hours.scrollIntoView({ block: "nearest" });
  }

  function showTimes(data: Availability, slots: Availability["slots"], durationMinutes: number) {
    message.textContent = "";
    inside<HTMLDivElement>("#bk-selection").replaceChildren();
    inside<HTMLDivElement>(".bk-hours > div").innerHTML = slots
      .filter((slot) => slot.maxMinutes >= durationMinutes)
      .map(
        ({ startsAt }) =>
          `<button data-time="${startsAt}" aria-pressed="false" aria-controls="bk-selection">${slotLabel(startsAt)}</button>`,
      )
      .join("");
    calendar.querySelectorAll<HTMLButtonElement>("[data-time]").forEach((button) => {
      button.onclick = () => {
        const previous = calendar.querySelector("[data-time][aria-pressed=true]");
        previous?.setAttribute("aria-pressed", "false");
        message.textContent = "";
        const selection = inside<HTMLDivElement>("#bk-selection");
        if (previous === button) {
          selection.replaceChildren();
          return;
        }
        button.setAttribute("aria-pressed", "true");
        details(selection, data, Number(button.dataset.time), durationMinutes);
      };
    });
  }

  function details(
    selection: HTMLDivElement,
    data: Availability,
    startsAt: number,
    durationMinutes: number,
  ) {
    const displayName = data.invitee.name;
    const available = reminderTime(startsAt, data.now) !== null;
    const summary = `<div class="bk-details"><h3 tabindex="-1"></h3><strong>${appointmentRange(startsAt, durationMinutes)}</strong></div>`;
    selection.innerHTML = `<div class="bk-columns">${summary}<div class="bk-fields"></div></div>`;
    const fields = selection.querySelector<HTMLDivElement>(".bk-fields")!;
    if (appointment) {
      fields.innerHTML = `<div class="bk-review">
        <p>Cette proposition remplacera celle du ${appointmentRange(appointment.startsAt, appointment.durationMinutes)}. L’autre personne recevra la nouvelle proposition.</p>
        <button class="bk-primary" data-propose>Proposer cette nouvelle heure</button></div>`;
      inside("[data-propose]").onclick = () => change({ next: startsAt, durationMinutes });
    } else {
      fields.innerHTML = `${bookingQuestions}<div data-followup hidden><form><label>Un petit mot (facultatif)<textarea name="note" maxlength="500" rows="3"></textarea></label>
        <label class="bk-check" ${available ? "" : "hidden"}><input name="reminder" type="checkbox"> Activer le rappel ${schedule.reminderHours} h avant</label>
        ${available ? "" : "<small>Il reste moins de " + schedule.reminderHours + " h. Le rappel ne sera pas envoyé.</small>"}
        <button class="bk-primary">Envoyer l’invitation</button>
        <small>Pour décliner, il faudra proposer une autre heure.</small></form></div>`;
      setupQuestions();
      const form = inside<HTMLFormElement>("form");
      const note = inside<HTMLTextAreaElement>("[name=note]");
      const reminder = inside<HTMLInputElement>("[name=reminder]");
      note.value = draft.note;
      reminder.checked = draft.reminder;
      const saveDraft = () => {
        draft = { note: note.value, reminder: reminder.checked };
      };
      form.oninput = saveDraft;
      form.onsubmit = (event) => {
        saveDraft();
        event.preventDefault();
        const answers = readAnswers();
        if (!answers) return;
        void run(async (signal) => {
          const result = await request<{ notified: boolean; smsOk: boolean }>(signal, {
            action: "book",
            startsAt,
            durationMinutes,
            ...answers,
            ...draft,
          });
          page(
            "Invitation envoyée",
            `<div class="bk-summary"><h3></h3><strong>${appointmentRange(startsAt, durationMinutes)}</strong>
          <p>La plage est réservée. Seule la personne invitée peut répondre depuis son compte.</p>
          <a class="button green" href="${bookingPath}">Mes rendez-vous</a></div>`,
          );
          inside("h3").textContent = "Avec " + displayName;

          if (!result.notified) message.textContent = warning;
          else if (!result.smsOk) message.textContent = smsWarning;
        });
      };
    }
    const heading = inside<HTMLHeadingElement>(".bk-details h3");
    heading.textContent = "Avec " + (appointment?.withName ?? displayName);
    heading.focus({ preventScroll: true });
    selection.scrollIntoView({ block: "nearest" });
  }

  function open(link = "") {
    if (!account || pending) return;
    appointment = undefined;
    draft = emptyForm();
    agenda = [];
    document.title = "Rendez-vous · Le camping à MJ";
    home.hidden = true;
    calendar.hidden = false;
    headerLink.setAttribute("aria-current", "page");
    page("Mes rendez-vous", '<button class="bk-link" data-retry>Réessayer</button>');
    const start = () =>
      void run(async (signal) => {
        agenda = await request<AgendaEntry[]>(signal, { action: "agenda" });
        token = link || agenda[0]?.token || "";
        if (token) manage(await request<Appointment>(signal, { action: "view", token }));
        else calendarPage(await request<Availability>(signal));
      });
    inside("[data-retry]").onclick = start;
    start();
  }
  const links = document.querySelectorAll<HTMLAnchorElement>("[data-booking]");
  function followRoute() {
    if (!account) return;
    const invitation = new URLSearchParams(location.hash.slice(1)).get("invitation");
    if (invitation) {
      // Accept old links from the home page as well. Keep the token out of browser history.
      history.replaceState(null, "", bookingPath);
      dismiss();
      open(invitation);
    } else if (isBookingRoute()) {
      if (calendar.hidden) open();
    } else if (!calendar.hidden) dismiss();
  }
  // A phone may resume an old tab without requesting the new HTML.
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src;
  async function refreshOnResume() {
    if (!import.meta.env.PROD || !entry || document.hidden || calendar.hidden || pending) return;
    try {
      const response = await fetch("/", { cache: "no-store", headers: { Accept: "text/html" } });
      if (!response.ok) return;
      const html = new DOMParser().parseFromString(await response.text(), "text/html");
      const latest = html.querySelector('script[type="module"][src]')?.getAttribute("src");
      if (latest && new URL(latest, response.url).href !== entry && !calendar.hidden && !pending)
        location.reload();
    } catch {
      // A temporary network failure should leave the invitation usable.
    }
  }
  document.addEventListener("visibilitychange", refreshOnResume);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) void refreshOnResume();
  });
  window.addEventListener("popstate", followRoute);
  window.addEventListener("hashchange", followRoute);
  return (id?: string) => {
    if (id === account) return;
    dismiss();
    account = id;
    links.forEach((link) => (link.hidden = !id));
    followRoute();
  };
}
