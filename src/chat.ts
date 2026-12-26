import { connect } from "void/ws";
import "./chat.css";
import { maleCanadianVoices } from "./canadian-voices";

function chefLabel() {
  const label = document.createElement("span");
  label.className = "chat-chef-label";
  label.innerHTML = `Et-IA-nne <span class="chat-bot">
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
      <path d="M8 2v2M1 8v2m14-2v2" />
      <rect x="2.5" y="4.5" width="11" height="9" rx="2.5" />
      <path d="M6 8v1.5M10 8v1.5" />
    </svg>Bot IA</span>`;
  return label;
}

export function setupChat(
  panel: HTMLElement,
  userId: string,
  activity?: {
    messages: (messages: { sequence: number; userId: string }[], history: boolean) => void;
    read: () => void;
  },
) {
  const container = panel.querySelector<HTMLElement>("#chat-container")!;
  const voiceSettings = panel.querySelector<HTMLElement>(".chat-voice")!;
  voiceSettings.innerHTML = `
    <strong>Voix du chef</strong>
    <label><input type="checkbox" /> Écouter les réponses du chef</label>
    <div class="chat-voice-picker">
      <select aria-label="Choisir la voix du chef"></select>
      <button type="button" class="chat-voice-preview">Essayer la voix</button>
    </div>
    <small></small>`;
  container.innerHTML = `
    <ol class="chat-messages" aria-label="Votre conversation commune avec Et-IA-nne" aria-live="polite" aria-relevant="additions" tabindex="0"></ol>
    <div class="chat-typing" role="status"><span></span><i aria-hidden="true"></i></div>
    <div class="chat-chef-jobs" role="status"></div>
    <button type="button" class="chat-voice-stop" hidden>Arrêter la voix</button>
    <form class="chat-form">
      <textarea id="chat-text" aria-label="Ton message" maxlength="1000" rows="1" required placeholder="Écris un message…" disabled></textarea>
      <button class="chat-invite-chef" type="button" aria-label="Inviter @Et-IA-nne, le bot IA" title="Inviter le bot IA Et-IA-nne à répondre">
        <span>Inviter </span>@<span>Et-IA-nne</span>
      </button>
      <button class="chat-send" type="submit" aria-label="Envoyer" disabled>
        <span>Envoyer</span>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 9-18 9 3-9zM6 12h15"/></svg>
      </button>
      <p class="chat-feedback" role="status"></p>
    </form>`;
  const list = container.querySelector<HTMLOListElement>(".chat-messages")!;
  const status = panel.querySelector<HTMLElement>(".chat-connection")!;
  const launcher = document.querySelector<HTMLElement>("#chat-people")!;
  const typing = container.querySelector<HTMLElement>(".chat-typing span")!;
  let typingTimer: ReturnType<typeof setTimeout> | undefined;
  let previousPeople: string | undefined;
  function showTyping(name = "", duration = 0) {
    clearTimeout(typingTimer);
    const label = duration > 0 ? `${name} écrit` : "";
    if (typing.textContent !== label) {
      const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 30;
      typing.textContent = label;
      if (atBottom) list.scrollTop = list.scrollHeight;
    }
    if (duration > 0) typingTimer = setTimeout(() => showTyping(), duration);
  }
  function showConnection(message: string) {
    previousPeople = undefined;
    status.textContent = message;
    launcher.replaceChildren();
    showTyping();
  }
  function showPeople(online: string[]) {
    const key = online.sort().join(",");
    if (previousPeople === key) return;
    previousPeople = key;
    const people = (["MJ", "Yan"] as const).map((name) => {
      const person = document.createElement("span");
      const connected = online.includes(name);
      person.className = connected ? "chat-person online" : "chat-person";
      person.title = `${name} ${connected ? "en ligne" : "hors ligne"}`;
      person.setAttribute("role", "img");
      person.setAttribute("aria-label", person.title);
      person.textContent = name;
      return person;
    });
    status.replaceChildren(...people, chefLabel());
    launcher.replaceChildren(...people.map((person) => person.cloneNode(true)));
  }
  showConnection("Connexion…");
  const feedback = container.querySelector<HTMLElement>(".chat-feedback")!;
  const form = container.querySelector<HTMLFormElement>("form")!;
  const input = container.querySelector<HTMLTextAreaElement>("textarea")!;
  const button = container.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const invite = container.querySelector<HTMLButtonElement>(".chat-invite-chef")!;
  const voice = voiceSettings.querySelector("input")!;
  const voiceStop = container.querySelector<HTMLButtonElement>(".chat-voice-stop")!;
  const voiceChoice = voiceSettings.querySelector("select")!;
  const voicePreview = voiceSettings.querySelector<HTMLButtonElement>(".chat-voice-preview")!;
  const chefJobs = container.querySelector<HTMLDivElement>(".chat-chef-jobs")!;
  const speech = "speechSynthesis" in window ? window.speechSynthesis : undefined;
  try {
    voice.checked = localStorage.getItem("camping-chef-speak") !== "off";
  } catch {
    voice.checked = true;
  }
  const ownMessages = new Map<string, string>();
  const jobRows = new Map<string, HTMLDivElement>();
  const retryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  let disposed = false;
  function setSpeaking(speaking: boolean) {
    voiceStop.hidden = !speaking;
    voicePreview.textContent = speaking ? "Arrêter la voix" : "Essayer la voix";
  }
  function stopSpeech() {
    speech?.cancel();
    setSpeaking(false);
  }
  function say(text: string, preview = false) {
    if (!speech || (!voice.checked && !preview) || disposed) return;
    stopSpeech();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "fr-CA";
    utterance.rate = 1;
    const selected = maleCanadianVoices(speech.getVoices()).find(
      (item) => item.voice.voiceURI === voiceChoice.value,
    );
    if (!selected) return;
    utterance.voice = selected.voice;
    utterance.lang = "fr-CA";
    utterance.onend = utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    speech.speak(utterance);
  }
  const loadVoices = () => {
    const voices = maleCanadianVoices(speech?.getVoices() ?? []);
    let saved = voiceChoice.value;
    try {
      saved = localStorage.getItem("camping-chef-voice") || saved;
    } catch {
      /* Optional preference. */
    }
    const preferred = voices.find((item) => item.voice.voiceURI === saved) ?? voices[0];
    voiceChoice.replaceChildren();
    for (const item of voices) voiceChoice.add(new Option(item.emoji, item.voice.voiceURI));
    if (preferred) voiceChoice.value = preferred.voice.voiceURI;
    voice.disabled = !voices.length;
    voiceSettings.querySelector<HTMLElement>(".chat-voice-picker")!.hidden = !voices.length;
    voiceSettings.querySelector("small")!.textContent = voices.length
      ? "Voix de synthèse fr-CA."
      : "Aucune voix masculine fr-CA compatible sur cet appareil.";
  };
  voiceChoice.addEventListener("change", () => {
    stopSpeech();
    try {
      localStorage.setItem("camping-chef-voice", voiceChoice.value);
    } catch {
      /* Optional preference. */
    }
  });
  voicePreview.addEventListener("click", () =>
    voiceStop.hidden
      ? say("Allô vous deux! On se prépare un bon petit souper?", true)
      : stopSpeech(),
  );
  speech?.addEventListener("voiceschanged", loadVoices);
  loadVoices();
  voice.addEventListener("change", () => {
    try {
      localStorage.setItem("camping-chef-speak", voice.checked ? "on" : "off");
    } catch {
      /* Optional preference. */
    }
    if (!voice.checked) stopSpeech();
  });
  voiceStop.addEventListener("click", stopSpeech);
  if (!speech) {
    voice.disabled = true;
    voiceSettings.querySelector("small")!.textContent =
      "Lecture vocale non offerte dans ce navigateur.";
  }
  const clock = new Intl.DateTimeFormat("fr-CA", { timeStyle: "short" });
  const day = new Intl.DateTimeFormat("fr-CA", { day: "numeric", month: "short" });
  const fullDate = new Intl.DateTimeFormat("fr-CA", { dateStyle: "short", timeStyle: "short" });
  const socket = connect("/chat", {
    heartbeat: 30000,
    createWebSocket: (url) => new WebSocket(`${url}?presence`),
  });
  const seen = new Set<string>();
  const pending = new Map<string, string>();
  let online = false;
  let lastTyping = 0;
  function reportTyping(active: boolean) {
    if (!online || disposed) return;
    const now = Date.now();
    if (active ? now - lastTyping < 2000 : !lastTyping) return;
    lastTyping = active ? now : 0;
    socket.send({ type: "chat.typing", active });
  }
  const draftKey = `camping-chat-draft-${userId}`;
  try {
    input.value = localStorage.getItem(draftKey) || "";
  } catch {
    /* Storage is optional. */
  }
  input.addEventListener("input", () => {
    reportTyping(Boolean(input.value.trim()));
    try {
      localStorage.setItem(draftKey, input.value);
    } catch {
      /* Storage is optional. */
    }
  });
  input.addEventListener("blur", () => reportTyping(false));
  list.addEventListener("scroll", () => activity?.read());
  socket.on("open", () => {
    if (disposed) return;
    online = true;
    showConnection("En ligne");
    input.disabled = false;
    button.disabled = false;
    for (const [id, text] of pending) socket.send({ type: "chat.message", id, text });
  });
  socket.on("close", (event) => {
    if (disposed) return;
    online = false;
    lastTyping = 0;
    button.disabled = true;
    if (event.code === 4001) {
      input.disabled = true;
      socket.close();
      stopSpeech();
      showConnection("Session terminée. Reconnecte-toi.");
      return;
    }
    showConnection("Reconnexion… ton brouillon reste ici.");
  });
  socket.on("error", () => {
    if (disposed) return;
    showConnection("Connexion interrompue. On réessaie…");
  });
  socket.on("message", (event) => {
    if (disposed) return;
    if (event.type === "chat.presence") {
      showPeople(event.people.map((person) => person.name));
      const other = event.people.find((person) => person.userId !== userId);
      showTyping(other?.name, other?.typingMs);
      return;
    }
    if (event.type === "chat.chef-status") {
      const timer = retryTimers.get(event.requestId);
      if (timer) clearTimeout(timer);
      retryTimers.delete(event.requestId);
      if (event.status === "done") {
        jobRows.get(event.requestId)?.remove();
        jobRows.delete(event.requestId);
        return;
      }
      let row = jobRows.get(event.requestId);
      if (!row) {
        row = document.createElement("div");
        jobRows.set(event.requestId, row);
        chefJobs.appendChild(row);
      }
      row.replaceChildren();
      const text = document.createElement("span");
      text.textContent = event.message;
      row.appendChild(text);
      const original = ownMessages.get(event.requestId);
      if (original) {
        const retry = document.createElement("button");
        retry.type = "button";
        retry.textContent = "Réinviter le chef";
        retry.hidden = event.status === "thinking";
        retry.addEventListener("click", () => {
          if (online) {
            retry.hidden = true;
            socket.send({ type: "chat.message", id: event.requestId, text: original });
          }
        });
        row.appendChild(retry);
        if (event.status === "thinking")
          retryTimers.set(
            event.requestId,
            setTimeout(() => {
              retry.hidden = false;
            }, 95000),
          );
      }
      return;
    }
    if (event.type === "chat.error") {
      feedback.textContent = event.message;
      return;
    }
    const messages = event.type === "chat.history" ? event.messages : [event.message];
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 100;
    const today = new Date();
    for (const message of messages) {
      if (message.userId === userId) ownMessages.set(message.id, message.text);
      const key = `${message.userId}:${message.id}`;
      if (message.userId === userId && pending.delete(message.id)) feedback.textContent = "";
      if (seen.has(key)) continue;
      seen.add(key);
      const item = document.createElement("li");
      item.className =
        message.userId === "chef-etienne-ai"
          ? "chat-chef"
          : message.userId === userId
            ? "chat-mine"
            : "chat-theirs";
      item.dataset.sequence = String(message.sequence);
      const author = document.createElement("strong");
      if (message.userId === "chef-etienne-ai") author.appendChild(chefLabel());
      else author.textContent = message.name;
      const text = document.createElement("p");
      text.textContent = message.text;
      const time = document.createElement("time");
      time.dateTime = message.createdAt;
      const created = new Date(message.createdAt);
      time.title = fullDate.format(created);
      time.textContent =
        created.toDateString() === today.toDateString()
          ? clock.format(created)
          : created.getFullYear() === today.getFullYear()
            ? `${day.format(created)} · ${clock.format(created)}`
            : time.title;
      if (message.userId === "chef-etienne-ai") {
        const avatar = document.createElement("img");
        avatar.src = "/animations/etienne-bonjour.webp";
        avatar.alt = "";
        avatar.setAttribute("aria-hidden", "true");
        avatar.className = "chat-chef-avatar";
        avatar.width = 36;
        avatar.height = 36;
        item.appendChild(avatar);
      }
      item.appendChild(author);
      item.appendChild(time);
      item.appendChild(text);
      const next = [...list.children].find(
        (child) => Number((child as HTMLElement).dataset.sequence) > message.sequence,
      );
      list.insertBefore(item, next || null);
      if (event.type === "chat.message" && message.userId === "chef-etienne-ai") say(message.text);
    }
    // Reconnection must not jump away from older messages being read.
    if (nearBottom) list.scrollTop = list.scrollHeight;
    activity?.messages(messages, event.type === "chat.history");
  });
  invite.addEventListener("click", () => {
    if (input.value.length + "@Et-IA-nne ".length > 1000) {
      feedback.textContent = "Fais un peu de place pour ajouter @Et-IA-nne à ton message.";
      return;
    }
    input.value = `@Et-IA-nne ${input.value}`;
    input.focus();
    input.dispatchEvent(new Event("input"));
  });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.repeat) return;
    event.preventDefault();
    if (!button.disabled && input.value.trim()) form.requestSubmit();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || !online) return;
    const id = crypto.randomUUID();
    pending.set(id, text);
    ownMessages.set(id, text);
    reportTyping(false);
    socket.send({ type: "chat.message", id, text });
    input.value = "";
    try {
      localStorage.removeItem(draftKey);
    } catch {
      /* Storage is optional. */
    }
    feedback.textContent = "Envoi en cours…";
  });
  return () => {
    disposed = true;
    showConnection("");
    speech?.removeEventListener("voiceschanged", loadVoices);
    stopSpeech();
    retryTimers.forEach((timer) => clearTimeout(timer));
    retryTimers.clear();
    ownMessages.clear();
    socket.close();
    voiceSettings.replaceChildren();
    container.replaceChildren();
  };
}
