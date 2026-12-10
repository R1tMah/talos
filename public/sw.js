// TALOS's service worker: push notifications only. There is deliberately no fetch handler
// and no caching, so the app is always the deployed one (no stale-app bugs).
// Payload (lib/push/types.ts): { title, body, tag, url }.

self.addEventListener("install", () => self.skipWaiting());
// Control open pages right away, so a notification tap can navigate them.
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "TALOS", {
      body: data.body || "",
      tag: data.tag || undefined,
      // A repeat with the same tag replaces the old one, and still alerts.
      renotify: Boolean(data.tag),
      icon: "/apple-icon",
      data: { url: data.url || "/" },
    }),
  );
});

// Focus an open TALOS window and take it to the notification's page, or open one there.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const win = wins.find((w) => new URL(w.url).origin === self.location.origin);
      if (!win) return self.clients.openWindow(url);
      await win.focus();
      try {
        await win.navigate(url);
      } catch {
        // Not controlled by this worker yet (navigate refuses): the page navigates itself.
        win.postMessage({ type: "talos:navigate", url });
      }
    })(),
  );
});
