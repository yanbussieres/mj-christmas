import { z } from "zod";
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
  let busy = false;
  let registration: ServiceWorkerRegistration | undefined;
  let generation = 0;
  const controls = [...document.querySelectorAll<HTMLButtonElement>(".activity-permission")];
  const supported =
    "Notification" in window &&
    "PushManager" in window &&
    "serviceWorker" in navigator &&
    window.isSecureContext;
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
    for (const button of testButtons) {
      button.hidden = !enabled;
      button.disabled = busy;
    }
    for (const button of controls) {
      button.disabled = !supported || busy;
      button.textContent = enabled ? "🔕 Désactiver les alertes" : "🔔 Activer les alertes";
      const status = button.parentElement?.querySelector("small");
      if (status)
        status.textContent =
          message ||
          (enabled
            ? "Alertes activées sur cet appareil, même si l’onglet est fermé."
            : "Sois averti des messages et de ton tour, même quand l’onglet est fermé.");
      if (!supported && status)
        status.textContent =
          "Sur iPhone ou iPad : ajoute le camping à l’écran d’accueil, puis active les alertes depuis son icône. Les badges restent disponibles ici.";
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
  async function pushRequest(path: string, body?: unknown) {
    const response = await fetch(`/api/push/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = z
      .object({ error: z.string().optional(), publicKey: z.string().nullable().optional() })
      .parse(await response.json());
    if (!response.ok) throw new Error(data.error || "Les alertes sont indisponibles. Réessaie.");
    return data;
  }
  async function restoreSubscription(currentGeneration: number) {
    if (!supported || Notification.permission !== "granted") return;
    registration = await navigator.serviceWorker.register("/notifications-sw.js");
    const subscription = await registration.pushManager.getSubscription();
    if (
      currentGeneration !== generation ||
      !subscription ||
      storageGet(storageKey("enabled")) !== "on"
    )
      return;
    await pushRequest("subscribe", subscription.toJSON());
    if (currentGeneration !== generation) return;
    enabled = true;
    updateControls();
  }
  const testButtons = controls.map((button) => {
    const test = document.createElement("button");
    test.type = "button";
    test.className = "activity-test";
    test.textContent = "Tester les alertes";
    test.hidden = true;
    button.insertAdjacentElement("afterend", test);
    test.addEventListener("click", async () => {
      if (busy) return;
      busy = true;
      updateControls();
      try {
        const subscription = await registration?.pushManager.getSubscription();
        if (!subscription) throw new Error("Réactive les alertes sur cet appareil.");
        await pushRequest("test", {
          endpoint: subscription.endpoint,
          channel: button.closest("#chat-panel") ? "chat" : "checkers",
        });
        updateControls("Test prévu dans 10 secondes. Tu peux fermer l’onglet pour essayer!");
      } catch (error) {
        updateControls(error instanceof Error ? error.message : "Le test n’a pas pu être envoyé.");
      } finally {
        busy = false;
        controls.forEach((button) => {
          button.disabled = !supported;
        });
        testButtons.forEach((button) => {
          button.disabled = false;
        });
      }
    });
    return test;
  });
  for (const button of controls)
    button.addEventListener("click", async () => {
      if (!supported || !userId || busy) return;
      const currentGeneration = generation;
      busy = true;
      updateControls();
      let message = "";
      try {
        if (enabled) {
          const subscription = await registration?.pushManager.getSubscription();
          if (subscription) {
            await pushRequest("unsubscribe", { endpoint: subscription.endpoint });
            await subscription.unsubscribe();
          }
          enabled = false;
          save(storageKey("enabled"), "off");
          void clearSystem("chat");
          void clearSystem("checkers");
        } else {
          const permission = await Notification.requestPermission();
          if (currentGeneration !== generation) return;
          if (permission !== "granted")
            throw new Error(
              "Alertes non autorisées. Les badges restent actifs; tu peux changer la permission dans ton navigateur.",
            );
          const { publicKey } = await pushRequest("config");
          if (!publicKey)
            throw new Error("Les alertes ne sont pas encore disponibles. Réessaie bientôt.");
          registration = await navigator.serviceWorker.register("/notifications-sw.js");
          await navigator.serviceWorker.ready;
          if (currentGeneration !== generation) return;
          let subscription = await registration.pushManager.getSubscription();
          const key = Uint8Array.from(
            atob(publicKey.replaceAll("-", "+").replaceAll("_", "/")),
            (char) => char.charCodeAt(0),
          );
          if (
            subscription &&
            subscription.options.applicationServerKey &&
            new Uint8Array(subscription.options.applicationServerKey).some(
              (value, index) => value !== key[index],
            )
          ) {
            await subscription.unsubscribe();
            subscription = null;
          }
          subscription ??= await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: key,
          });
          if (currentGeneration !== generation) return;
          await pushRequest("subscribe", subscription.toJSON());
          if (currentGeneration !== generation) return;
          enabled = true;
          save(storageKey("enabled"), "on");
        }
      } catch (error) {
        message =
          error instanceof Error
            ? error.message
            : "Les alertes sont indisponibles; les badges restent actifs.";
      } finally {
        busy = false;
        updateControls(message);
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
      enabled = false;
      if (id && supported)
        void restoreSubscription(generation).catch(() => {
          updateControls("Réactive les alertes pour reconnecter cet appareil.");
        });
      if (!id) {
        void clearSystem("chat");
        void clearSystem("checkers");
      }
      updateControls();
      render();
    },
    chatMessages(messages: { sequence: number; userId: string }[], _history: boolean) {
      if (!userId) return;
      chat.receive(messages, userId, reading("chat"));
      if (chat.readThrough !== null) save(storageKey("chat"), String(chat.readThrough));
      render();
    },
    checkersState(game: CheckersSnapshot, player: DraughtsPlayer) {
      if (!userId) return;
      const activity = checkersActivity(game, player);
      const nextKey = `${game.id}:${game.revision}:${activity?.label ?? ""}`;
      if (nextKey === gameKey) return;
      gameKey = nextKey;
      gameLabel = activity && nextKey !== dismissedGame ? activity.label : "";
      render();
      markRead("checkers");
      if (!activity) void clearSystem("checkers");
    },
  };
}
