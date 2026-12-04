import { connect } from "void/ws";
import "./chat.css";
import { maleCanadianVoices } from "./canadian-voices";

export function setupChat(
  container: HTMLElement,
  userId: string,
  activity?: {
    messages: (messages: { sequence: number; userId: string }[], history: boolean) => void;
    read: () => void;
  },
) {
  container.innerHTML = `<div class="chat-card"><div class="chat-heading"><span aria-hidden="true">✉</span><div><h3>Le petit salon du camping</h3><p class="chat-connection" role="status">Connexion au camping…</p></div></div><p class="chat-chef-disclosure"><strong>Et-IA-nne</strong><br />Mentionne <b>@Et-IA-nne</b> pour l’inviter à répondre.</p><details class="chat-voice-settings"><summary>Voix du chef</summary><div class="chat-voice"><label><input type="checkbox" /> Écouter les réponses du chef</label><button type="button" hidden>Arrêter la voix</button><label><select class="chat-voice-choice" aria-label="Choisir la voix du chef"></select></label><button type="button" class="chat-voice-preview">Essayer la voix</button><small>Voix de synthèse du navigateur.</small></div></details><ol class="chat-messages" aria-label="Votre conversation commune avec Et-IA-nne" aria-live="polite" aria-relevant="additions"></ol><div class="chat-chef-jobs" role="status"></div><form class="chat-form"><textarea id="chat-text" aria-label="Ton message" maxlength="1000" rows="3" required placeholder="Allô vous deux! Ou @Et-IA-nne, une idée pour le souper?" disabled></textarea><div><button class="button green" type="submit" disabled>Envoyer</button></div><button class="chat-invite-chef" type="button">🍲 Inviter @Et-IA-nne</button><p class="chat-feedback" role="status"></p><details class="chat-chef-sources"><summary>Les inspirations du personnage</summary><p>Personnage fictif inspiré de contenus culinaires publics; ce n’est pas Étienne Nadeau et il ne représente pas ses restaurants. Une IA peut se tromper. Ses idées ne sont pas des recettes ou des propos officiels. <a href="https://linktr.ee/etienne.nadeauu" target="_blank" rel="noopener noreferrer">Profil public</a> · <a href="https://etiennenadeau.gronda.com/" target="_blank" rel="noopener noreferrer">cuisine et publications</a> · <a href="https://asginfluence.com/etiennenadeau" target="_blank" rel="noopener noreferrer">présentation publique</a>.</p></details></form></div>`;
  const list = container.querySelector<HTMLOListElement>(".chat-messages")!;
  const status = container.querySelector<HTMLElement>(".chat-connection")!;
  const feedback = container.querySelector<HTMLElement>(".chat-feedback")!;
  const form = container.querySelector<HTMLFormElement>("form")!;
  const input = container.querySelector<HTMLTextAreaElement>("textarea")!;
  const button = container.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const invite = container.querySelector<HTMLButtonElement>(".chat-invite-chef")!;
  const voice = container.querySelector<HTMLInputElement>(".chat-voice input")!;
  const voiceStop = container.querySelector<HTMLButtonElement>(".chat-voice button")!;
  const voiceChoice = container.querySelector("select")!;
  const voicePreview = container.querySelector<HTMLButtonElement>(".chat-voice-preview")!;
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
  function stopSpeech() {
    speech?.cancel();
    voiceStop.hidden = true;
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
    utterance.onend = () => {
      voiceStop.hidden = true;
    };
    utterance.onerror = () => {
      voiceStop.hidden = true;
    };
    voiceStop.hidden = false;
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
    voiceChoice.disabled = !voices.length;
    voicePreview.disabled = !speech || !voices.length;
    container.querySelector<HTMLElement>(".chat-voice small")!.textContent = voices.length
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
    say("Allô vous deux! On se prépare un bon petit souper?", true),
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
    container.querySelector<HTMLElement>(".chat-voice small")!.textContent =
      "Lecture vocale non offerte dans ce navigateur.";
  }
  const socket = connect("/chat");
  const seen = new Set<string>();
  const pending = new Map<string, string>();
  let online = false;
  const draftKey = `camping-chat-draft-${userId}`;
  try {
    input.value = localStorage.getItem(draftKey) || "";
  } catch {
    /* Storage is optional. */
  }
  input.addEventListener("input", () => {
    try {
      localStorage.setItem(draftKey, input.value);
    } catch {
      /* Storage is optional. */
    }
  });
  list.addEventListener("scroll", () => activity?.read());
  socket.on("open", () => {
    if (disposed) return;
    online = true;
    status.textContent = "Connectés au même petit coin";
    input.disabled = false;
    button.disabled = false;
    for (const [id, text] of pending) socket.send({ type: "chat.message", id, text });
  });
  socket.on("close", (event) => {
    if (disposed) return;
    if (event.code === 4001) {
      online = false;
      input.disabled = true;
      button.disabled = true;
      socket.close();
      stopSpeech();
      status.textContent = "Session terminée. Reconnecte-toi.";
      return;
    }
    online = false;
    button.disabled = true;
    status.textContent = "Reconnexion… ton brouillon reste ici.";
  });
  socket.on("error", () => {
    if (disposed) return;
    status.textContent = "Connexion interrompue. On réessaie…";
  });
  socket.on("message", (event) => {
    if (disposed) return;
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
    for (const message of messages) {
      if (message.userId === userId) ownMessages.set(message.id, message.text);
      const key = `${message.userId}:${message.id}`;
      if (message.userId === userId && pending.delete(message.id))
        feedback.textContent = "Message envoyé et sauvegardé.";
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
      author.textContent = message.userId === "chef-etienne-ai" ? "Et-IA-nne" : message.name;
      const text = document.createElement("p");
      text.textContent = message.text;
      const time = document.createElement("time");
      time.dateTime = message.createdAt;
      time.textContent = new Intl.DateTimeFormat("fr-CA", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(message.createdAt));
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
      item.appendChild(text);
      item.appendChild(time);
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
    speech?.removeEventListener("voiceschanged", loadVoices);
    stopSpeech();
    retryTimers.forEach((timer) => clearTimeout(timer));
    retryTimers.clear();
    ownMessages.clear();
    socket.close();
    container.replaceChildren();
  };
}
