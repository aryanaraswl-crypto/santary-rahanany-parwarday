const CACHE_NAME = "center-attendance-shell-v39-dashboard-only-partner-logo";
const APP_SHELL = ["/", "/manifest.webmanifest", "/icons/etc-apple-touch-icon.png?v=etc-20261229", "/icons/etc-app-icon.jpg?v=etc-20261229"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith("center-attendance-") && key !== CACHE_NAME).map(key => caches.delete(key))
  )));
  self.clients.claim();
});
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data?.text() || "" }; }
  const title = data.title || "ئاگاداری سەنتەر";
  const options = {
    body: data.body || "ئاگادارکردنەوەیەکی نوێ هەیە.",
    icon: "/icons/etc-app-icon.jpg?v=etc-20261229",
    badge: "/icons/etc-app-icon.jpg?v=etc-20261229",
    tag: data.tag || "center-attendance-notice",
    data: { url: data.url || "/" },
    renotify: false
  };
  event.waitUntil(self.registration.showNotification(title, options));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const client of list) {
      if (client.url.startsWith(self.location.origin) && "focus" in client) return client.focus();
    }
    return clients.openWindow(target);
  }));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) { const copy = response.clone(); caches.open(CACHE_NAME).then(cache => cache.put("/", copy)); }
      return response;
    }).catch(() => caches.match("/")));
    return;
  }
  if (APP_SHELL.some(path => new URL(path,self.location.origin).pathname===url.pathname)) event.respondWith(caches.match(request).then(cached => cached || fetch(request)));
});
