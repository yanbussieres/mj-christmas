import { connect } from "void/ws";
import "./chat.css";

export function setupChat(container: HTMLElement, userId: string) {
  container.innerHTML = `<div class="chat-card"><div class="chat-heading"><span aria-hidden="true">✉</span><div><h3>Le petit salon du camping</h3><p class="chat-connection" role="status">Connexion au camping…</p></div></div><p class="chat-chef-disclosure"><strong>Étienne du camping · personnage IA</strong><br />Mentionne <b>@etienne</b> pour l’inviter à répondre.</p><ol class="chat-messages" aria-label="Votre conversation commune avec Étienne IA" aria-live="polite" aria-relevant="additions"></ol><div class="chat-chef-jobs" role="status"></div><form class="chat-form"><label for="chat-text">Un mot, une idée, une niaiserie…</label><textarea id="chat-text" maxlength="1000" rows="3" required placeholder="Allô vous deux! Ou @etienne, une idée pour le souper?" disabled></textarea><div><small>Fil partagé et sauvegardé · @etienne reçoit les 10 derniers messages seulement lorsqu’il est invité.</small><button class="button green" type="submit" disabled>Envoyer</button></div><button class="chat-invite-chef" type="button">🍲 Inviter @etienne</button><p class="chat-feedback" role="status"></p><div class="chat-voice"><label><input type="checkbox" /> Écouter les réponses du chef</label><button type="button" hidden>Arrêter la voix</button><small>Voix de synthèse du navigateur.</small></div><details class="chat-chef-sources"><summary>Les inspirations du personnage</summary><p>Personnage fictif inspiré de contenus culinaires publics; ce n’est pas Étienne Nadeau et il ne représente pas ses restaurants. Une IA peut se tromper. Ses idées ne sont pas des recettes ou des propos officiels. <a href="https://linktr.ee/etienne.nadeauu" target="_blank" rel="noopener noreferrer">Profil public</a> · <a href="https://etiennenadeau.gronda.com/" target="_blank" rel="noopener noreferrer">cuisine et publications</a> · <a href="https://asginfluence.com/etiennenadeau" target="_blank" rel="noopener noreferrer">présentation publique</a>.</p></details></form></div>`;
  const list = container.querySelector<HTMLOListElement>(".chat-messages")!;
  const status = container.querySelector<HTMLElement>(".chat-connection")!;
  const feedback = container.querySelector<HTMLElement>(".chat-feedback")!;
  const form = container.querySelector<HTMLFormElement>("form")!;
  const input = container.querySelector<HTMLTextAreaElement>("textarea")!;
  const button = container.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const invite = container.querySelector<HTMLButtonElement>(".chat-invite-chef")!;
  const voice = container.querySelector<HTMLInputElement>(".chat-voice input")!;
  const voiceStop = container.querySelector<HTMLButtonElement>(".chat-voice button")!;
  const chefJobs = container.querySelector<HTMLDivElement>(".chat-chef-jobs")!;
  const speech = "speechSynthesis" in window ? window.speechSynthesis : undefined;
  const ownMessages = new Map<string, string>();
  const jobRows = new Map<string, HTMLDivElement>();
  const retryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  let disposed = false;
  function stopSpeech() {
    speech?.cancel();
    voiceStop.hidden = true;
  }
  function say(text: string) {
    if (!speech || !voice.checked || disposed) return;
    stopSpeech();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "fr-CA";
    utterance.rate = 0.95;
    const voices = speech.getVoices();
    utterance.voice =
      voices.find((item) => item.lang.toLowerCase() === "fr-ca") ??
      voices.find((item) => item.lang.toLowerCase().startsWith("fr")) ??
      null;
    utterance.onend = () => {
      voiceStop.hidden = true;
    };
    utterance.onerror = () => {
      voiceStop.hidden = true;
    };
    voiceStop.hidden = false;
    speech.speak(utterance);
  }
  voice.addEventListener("change", () => {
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
      author.textContent = message.name;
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
    if (nearBottom || event.type === "chat.history") list.scrollTop = list.scrollHeight;
  });
  invite.addEventListener("click", () => {
    if (input.value.length > 990) {
      feedback.textContent = "Fais un peu de place pour ajouter @etienne à ton message.";
      return;
    }
    input.value = `@etienne ${input.value}`;
    input.focus();
    input.dispatchEvent(new Event("input"));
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
    stopSpeech();
    retryTimers.forEach((timer) => clearTimeout(timer));
    retryTimers.clear();
    ownMessages.clear();
    socket.close();
    container.replaceChildren();
  };
}
