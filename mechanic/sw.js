// Offline shell for /mechanic/. Caches the app page and manifest only.
// Bump CACHE on every shell change or installed devices keep serving the old app.
// API calls are never cached; the page queues records itself until the
// endpoint confirms a save.
const CACHE = "bay-shop-floor-v2";
const SHELL = ["/mechanic/", "/mechanic/manifest.webmanifest", "/mechanic/icon-180.png", "/mechanic/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (!url.pathname.startsWith("/mechanic/")) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) caches.open(CACHE).then((cache) => cache.put(event.request, response.clone()));
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }).then((hit) => hit || caches.match("/mechanic/")))
  );
});
