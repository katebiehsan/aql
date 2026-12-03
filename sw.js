/* Aql startet aus dem Speicher des Geräts und lädt im Hintergrund nach (stale-while-revalidate).
   Hat sich eine Datei geändert, bekommt die App eine Nachricht und zeigt „Neue Version“.
   Nur eigene Dateien; OpenRouter und alles Fremde geht direkt ins Netz. */
const CACHE = "aql";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

async function tell() {
  for (const c of await self.clients.matchAll({ type: "window" })) c.postMessage("aql-update");
}
async function refresh(req, key, cached) {
  const cache = await caches.open(CACHE);
  const res = await fetch(req.url, { cache: "no-cache", credentials: "same-origin" });
  if (!res.ok || res.type !== "basic") return res;
  if (cached) {
    const [a, b] = await Promise.all([cached.arrayBuffer(), res.clone().arrayBuffer()]);
    const same = a.byteLength === b.byteLength && new Uint8Array(a).every((x, i) => x === new Uint8Array(b)[i]);
    if (!same) { await cache.put(key, res.clone()); tell(); }
  } else await cache.put(key, res.clone());
  return res;
}
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || req.headers.has("range") || url.pathname.endsWith("/sw.js")) return;
  const nav = req.mode === "navigate";
  const key = nav ? new URL("index.html", self.registration.scope).href : req.url;
  e.respondWith((async () => {
    const cached = await caches.match(key);
    /* Bibliotheken ändern sich nie: einmal laden, dann nur noch aus dem Speicher */
    if (cached && url.pathname.includes("/vendor/")) return cached;
    const fresh = refresh(req, key, cached?.clone());   /* Kopie: das Original geht an die Seite */
    if (cached) { e.waitUntil(fresh.catch(() => {})); return cached; }
    return fresh;
  })());
});
