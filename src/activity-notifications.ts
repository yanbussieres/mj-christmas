import type { DraughtsPlayer } from "rapid-draughts";
import type { CheckersSnapshot } from "../shared/checkers";
import { ChatUnread, checkersActivity } from "./activity-state";
import "./activity-notifications.css";

type Channel = "chat" | "checkers";
export function setupActivityNotifications(options: {
  chatButton: HTMLButtonElement;
  checkersButton: HTMLButtonElement;
  isOpen: (channel: Channel) => boolean;
  open: (channel: Channel) => void;
}) {
  const originalTitle = document.title;
  const badges = { chat: document.createElement("span"), checkers: document.createElement("span") };
  for (const channel of ["chat", "checkers"] as const) {
    badges[channel].className = "activity-badge";
    badges[channel].hidden = true;
    badges[channel].setAttribute("aria-hidden", "true");
    options[`${channel}Button`].appendChild(badges[channel]);
  }
  let userId: string | undefined;
  let chat = new ChatUnread(null);
  let gameKey = "";
  let gameLabel = "";
  let dismissedGame = "";
  let enabled = false;
  let registration: ServiceWorkerRegistration | undefined;
  let generation = 0;
  const controls = [...document.querySelectorAll<HTMLButtonElement>(".activity-permission")];
  const supported =
    "Notification" in window && "serviceWorker" in navigator && window.isSecureContext;
  const storageGet = (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const save = (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* Optional on this device. */
    }
  };
  const reading = (channel: Channel) =>
    !document.hidden && document.hasFocus() && options.isOpen(channel);
  const storageKey = (kind: string) => `camping-activity-${userId}-${kind}`;
  function updateControls(message = "") {
    for (const button of controls) {
      button.disabled = !supported;
      button.textContent = enabled ? "🔕 Désactiver les alertes" : "🔔 Activer les alertes";
      const status = button.parentElement?.querySelector("small");
      if (status)
        status.textContent =
          message ||
          (enabled
            ? "Alertes activées tant que le site reste ouvert."
            : "Badges toujours actifs. Alertes du navigateur facultatives, site ouvert.");
      if (!supported && status)
        status.textContent = "Les badges restent disponibles dans ce navigateur.";
    }
  }
  async function clearSystem(channel: Channel) {
    try {
      if (!supported) return;
      registration ??= await navigator.serviceWorker.getRegistration();
      const notifications = await registration?.getNotifications({ tag: `camping-${channel}` });
      notifications?.forEach((notification) => notification.close());
    } catch {
      /* Badges work even if system notifications are unavailable. */
    }
  }
  function render() {
    const count = chat.unread.size;
    badges.chat.textContent = count > 99 ? "99+" : String(count);
    badges.chat.hidden = !count;
    badges.checkers.textContent = gameLabel;
    badges.checkers.hidden = !gameLabel;
    options.chatButton.setAttribute(
      "aria-label",
      count
        ? `La jasette, ${count} message${count > 1 ? "s" : ""} non lu${count > 1 ? "s" : ""}`
        : "La jasette",
    );
    options.checkersButton.setAttribute(
      "aria-label",
      gameLabel ? `Les dames, ${gameLabel}` : "Ouvrir notre partie de dames",
    );
    document.title =
      count || gameLabel
        ? `(${count + Number(Boolean(gameLabel))}) ${originalTitle}`
        : originalTitle;
  }
  async function notify(channel: Channel, body: string) {
    if (
      !userId ||
      !enabled ||
      !supported ||
      Notification.permission !== "granted" ||
      reading(channel)
    )
      return;
    const currentGeneration = generation;
    const requestedGame = gameKey;
    try {
      registration ??= await navigator.serviceWorker.register("/notifications-sw.js");
      await navigator.serviceWorker.ready;
      if (currentGeneration !== generation || !enabled || reading(channel)) return;
      if (channel === "chat" ? !chat.unread.size : !gameLabel || requestedGame !== gameKey) return;
      await registration.showNotification(
        channel === "chat" ? "La jasette du camping" : "Les dames · MJ et Yan",
        {
          body,
          tag: `camping-${channel}`,
          data: { channel },
        },
      );
    } catch {
      updateControls("Les alertes sont indisponibles; surveille les badges sur les bulles.");
    }
  }
  for (const button of controls)
    button.addEventListener("click", async () => {
      if (!supported || !userId) return;
      const currentGeneration = generation;
      if (enabled) {
        enabled = false;
        save(storageKey("enabled"), "off");
        void clearSystem("chat");
        void clearSystem("checkers");
        updateControls();
        return;
      }
      try {
        const permission = await Notification.requestPermission();
        if (currentGeneration !== generation) return;
        enabled = permission === "granted";
        save(storageKey("enabled"), enabled ? "on" : "off");
        if (enabled) registration = await navigator.serviceWorker.register("/notifications-sw.js");
        updateControls(
          enabled
            ? ""
            : "Alertes non autorisées. Les badges restent actifs; tu peux changer la permission dans ton navigateur.",
        );
      } catch {
        updateControls("Les alertes sont indisponibles; les badges restent actifs.");
      }
    });
  function markRead(channel: Channel) {
    if (!userId || !reading(channel)) return;
    if (channel === "chat") {
      chat.read();
      save(storageKey("chat"), String(chat.readThrough));
    } else {
      dismissedGame = gameKey;
      gameLabel = "";
      save(storageKey("checkers"), dismissedGame);
    }
    void clearSystem(channel);
    render();
  }
  const focus = () => {
    markRead("chat");
    markRead("checkers");
  };
  window.addEventListener("focus", focus);
  document.addEventListener("visibilitychange", focus);
  window.addEventListener("storage", (event) => {
    if (!userId) return;
    if (event.key === storageKey("chat") && event.newValue !== null) {
      const cursor = Number(event.newValue);
      if (!Number.isFinite(cursor) || cursor < (chat.readThrough ?? 0)) return;
      chat.readThrough = cursor;
      for (const sequence of chat.unread) if (sequence <= cursor) chat.unread.delete(sequence);
    }
    if (event.key === storageKey("checkers")) {
      dismissedGame = event.newValue || "";
      if (dismissedGame === gameKey) gameLabel = "";
    }
    if (event.key === storageKey("enabled")) {
      enabled = supported && Notification.permission === "granted" && event.newValue === "on";
      updateControls();
    }
    render();
  });
  navigator.serviceWorker?.addEventListener("message", (event) => {
    if (event.data?.type !== "camping.open" || !userId) return;
    if (event.data.channel === "chat" || event.data.channel === "checkers")
      options.open(event.data.channel);
  });
  updateControls();
  return {
    markRead,
    setUser(id?: string) {
      generation++;
      userId = id;
      const saved = id ? storageGet(storageKey("chat")) : null;
      const cursor = saved === null ? null : Number(saved);
      chat = new ChatUnread(
        cursor !== null && Number.isFinite(cursor) && cursor >= 0 ? cursor : null,
      );
      dismissedGame = id ? storageGet(storageKey("checkers")) || "" : "";
      gameKey = "";
      gameLabel = "";
      enabled = Boolean(
        id &&
        supported &&
        Notification.permission === "granted" &&
        storageGet(storageKey("enabled")) === "on",
      );
      if (!id) {
        void clearSystem("chat");
        void clearSystem("checkers");
      }
      updateControls();
      render();
    },
    chatMessages(messages: { sequence: number; userId: string }[], history: boolean) {
      if (!userId) return;
      const first = chat.readThrough === null;
      const fresh = chat.receive(messages, userId, reading("chat"));
      if (chat.readThrough !== null) save(storageKey("chat"), String(chat.readThrough));
      render();
      if (fresh && !(first && history))
        void notify("chat", "Un nouveau message t’attend dans la jasette.");
    },
    checkersState(game: CheckersSnapshot, player: DraughtsPlayer) {
      if (!userId) return;
      const activity = checkersActivity(game, player);
      const nextKey = `${game.id}:${game.revision}:${activity?.label ?? ""}`;
      if (nextKey === gameKey) return;
      const first = !gameKey;
      gameKey = nextKey;
      gameLabel = activity && nextKey !== dismissedGame ? activity.label : "";
      render();
      markRead("checkers");
      if (activity && gameLabel && !first) void notify("checkers", activity.text);
      if (!activity) void clearSystem("checkers");
    },
  };
}
