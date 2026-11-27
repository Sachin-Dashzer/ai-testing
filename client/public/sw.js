/**
 * Ankit Desk – app shell cache, so the home-screen app opens instantly and survives a dropped signal.
 * Tasks are never served stale: /api, /whatsapp, /mcp and /health always go to the network.
 * Bump V after changing this file.
 */
const V = "desk-v1";
const SHELL = ["/", "/index.html", "/legacy/desk.js", "/legacy/desk.css", "/legacy/desk-body.html", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png"];
const LIVE = ["/api", "/whatsapp", "/mcp", "/health"];

self.addEventListener("install", (e) => {
  // one by one: a missing file must not fail the whole install
  e.waitUntil(caches.open(V).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  if (sameOrigin && LIVE.some((p) => url.pathname === p || url.pathname.startsWith(p + "/"))) return;

  // The page itself: fresh when online, the cached shell when not
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/index.html").then((hit) => hit || caches.match("/"))));
    return;
  }

  const cacheable = sameOrigin || url.hostname.endsWith("googleapis.com") || url.hostname.endsWith("gstatic.com");
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (cacheable && res.ok) {
            const copy = res.clone();
            caches.open(V).then((c) => c.put(req, copy));
          }
          return res;
        })
    )
  );
});
