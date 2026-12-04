self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Web Push wakes this worker even when no camping tab is open.
self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let payload = {};
      try {
        payload = event.data?.json() || {};
      } catch {
        /* Generic fallback. */
      }
      const channel = payload.channel === "checkers" ? "checkers" : "chat";
      await self.registration.showNotification(
        channel === "chat" ? "La jasette du camping" : "Les dames · MJ et Yan",
        {
          body: typeof payload.body === "string" ? payload.body : "Du nouveau t’attend au camping!",
          icon: "/app-icon-192.png",
          badge: "/app-icon-192.png",
          tag: `camping-${channel}`,
          data: { channel },
        },
      );
    })(),
  );
});

// Notifications only: no fetch handler or offline cache.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const channel = event.notification.data?.channel === "checkers" ? "checkers" : "chat";
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const tab = tabs.find((client) => new URL(client.url).pathname === "/");
      if (tab) {
        await tab.focus();
        tab.postMessage({ type: "camping.open", channel });
      } else await self.clients.openWindow(channel === "checkers" ? "/#dames" : "/#jasette");
    })(),
  );
});
