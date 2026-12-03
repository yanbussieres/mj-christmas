import { connect } from "void/ws";
import "./chat.css";

export function setupChat(container: HTMLElement, userId: string) {
  container.innerHTML = `<div class="chat-card"><div class="chat-heading"><span aria-hidden="true">✉</span><div><h3>Notre petit coin à deux</h3><p class="chat-connection" role="status">Connexion au camping…</p></div></div><ol class="chat-messages" aria-label="Votre conversation" aria-live="polite" aria-relevant="additions"></ol><form class="chat-form"><label for="chat-text">Un mot, une idée, une niaiserie…</label><textarea id="chat-text" maxlength="1000" rows="3" required placeholder="Allô toi!" disabled></textarea><div><small>Privé entre MJ et Yan · historique sauvegardé</small><button class="button green" type="submit" disabled>Envoyer</button></div><p class="chat-feedback" role="status"></p></form></div>`;
  const list = container.querySelector<HTMLOListElement>(".chat-messages")!;
  const status = container.querySelector<HTMLElement>(".chat-connection")!;
  const feedback = container.querySelector<HTMLElement>(".chat-feedback")!;
  const form = container.querySelector<HTMLFormElement>("form")!;
  const input = container.querySelector<HTMLTextAreaElement>("textarea")!;
  const button = container.querySelector<HTMLButtonElement>("button")!;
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
    online = true;
    status.textContent = "Connectés au même petit coin";
    input.disabled = false;
    button.disabled = false;
    for (const [id, text] of pending) socket.send({ type: "chat.message", id, text });
  });
  socket.on("close", () => {
    online = false;
    button.disabled = true;
    status.textContent = "Reconnexion… ton brouillon reste ici.";
  });
  socket.on("error", () => {
    status.textContent = "Connexion interrompue. On réessaie…";
  });
  socket.on("message", (event) => {
    if (event.type === "chat.error") {
      feedback.textContent = event.message;
      return;
    }
    const messages = event.type === "chat.history" ? event.messages : [event.message];
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 100;
    for (const message of messages) {
      const key = `${message.userId}:${message.id}`;
      if (message.userId === userId && pending.delete(message.id))
        feedback.textContent = "Message envoyé et sauvegardé.";
      if (seen.has(key)) continue;
      seen.add(key);
      const item = document.createElement("li");
      item.className = message.userId === userId ? "chat-mine" : "chat-theirs";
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
      item.appendChild(author);
      item.appendChild(text);
      item.appendChild(time);
      const next = [...list.children].find(
        (child) => Number((child as HTMLElement).dataset.sequence) > message.sequence,
      );
      list.insertBefore(item, next || null);
    }
    if (nearBottom || event.type === "chat.history") list.scrollTop = list.scrollHeight;
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || !online) return;
    const id = crypto.randomUUID();
    pending.set(id, text);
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
    socket.close();
    container.replaceChildren();
  };
}
