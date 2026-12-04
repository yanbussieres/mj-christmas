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
