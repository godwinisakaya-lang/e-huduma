// EHUDUMA service worker. v2: never caches API, auth or customer data; works offline for public pages.
const CACHE = "ehuduma-v2";
const SHELL = ["/", "/manifest.json", "/icon.svg", "/icon-192.png", "/media/hero-poster.jpg"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))));
  self.clients.claim();
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Only same-origin GETs. Supabase (API, auth, storage, functions) is another origin and is never cached.
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (req.headers.get("range")) return;                       // let video streaming go straight to the network
  // Built assets are content-hashed: cache-first.
  if (url.pathname.startsWith("/assets/")) {
    e.respondWith(caches.match(req).then((m) => m || fetch(req).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(req, c)); } return r; })));
    return;
  }
  // Pages: network-first, fall back to the cached app shell when offline.
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then((r) => { if (r.ok && !/^\/(account|agent|admin)/.test(url.pathname)) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(req, c)); } return r; })
      .catch(() => caches.match(req).then((m) => m || caches.match("/"))));
    return;
  }
  // Other static files (logos, icons): stale-while-revalidate.
  e.respondWith(caches.match(req).then((m) => {
    const net = fetch(req).then((r) => { if (r.ok && r.type === "basic") { const c = r.clone(); caches.open(CACHE).then((x) => x.put(req, c)); } return r; }).catch(() => m);
    return m || net;
  }));
});
