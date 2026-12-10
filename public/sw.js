const cacheName = "btc-offline-v1";
const offline = new URL("offline.html", self.registration.scope).href;
self.addEventListener("install", event => event.waitUntil(caches.open(cacheName).then(cache => cache.add(offline))));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  if (event.request.mode !== "navigate" || !event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith(fetch(event.request).catch(async () => (await caches.match(offline)) || Response.error()));
});
