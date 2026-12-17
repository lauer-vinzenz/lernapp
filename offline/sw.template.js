/* Service Worker der Offline-Version (von build.py erzeugt – nicht von Hand ändern).
   Speichert alle Dateien für offline und entschlüsselt die Inhalte (c/*.bin) mit dem Schlüssel,
   den die Entsperr-Seite nach Eingabe des Passworts in IndexedDB ablegt. */
const VERSION = "__VERSION__";
const CACHE = "ud-" + VERSION;
const PLAIN = __PLAIN__;
const ENC = __ENC__;
const SCOPE = new URL(self.registration.scope);
const LOADER = new URL("index.html", SCOPE).href;
const enc = new TextEncoder();
const TYPES = { html: "text/html; charset=utf-8", md: "text/markdown; charset=utf-8", json: "application/json; charset=utf-8",
  js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
  svg: "image/svg+xml", woff2: "font/woff2" };

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(PLAIN.concat(ENC).map((f) =>
    fetch(new Request(f, { cache: "reload" })).then((r) => {
      if (!r.ok) throw new Error("Precache fehlgeschlagen: " + f + " (" + r.status + ")");
      return c.put(f, r);
    })))));
});
self.addEventListener("message", (e) => { if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith("ud-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const fromCache = (req) => caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true }));
const offline = () => new Response("", { status: 504, statusText: "offline" });
function cacheFirst(req) {
  return fromCache(req).then((h) => h || fetch(req).then((r) => {
    if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); }
    return r;
  }).catch(offline));
}
function networkFirst(req) {
  const net = fetch(req).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(LOADER, cp)); } return r; });
  const cached = () => fromCache(LOADER);
  const timeout = new Promise((ok) => setTimeout(ok, 4000)).then(cached);
  return Promise.race([net.catch(cached), timeout.then((h) => h || net)])
    .then((r) => r || net.catch(() => new Response("Offline und nicht im Speicher.", { status: 503 })));
}

function keys() {
  return new Promise((ok) => {
    const r = indexedDB.open("ud-keys", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("k");
    r.onerror = () => ok(null);
    r.onsuccess = () => { const q = r.result.transaction("k").objectStore("k").get("keys"); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); };
  });
}
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

async function decrypted(path, nav) {
  const k = await keys();
  if (!k) return nav ? Response.redirect(SCOPE.href, 302) : new Response("", { status: 401 });
  const name = hex(await crypto.subtle.sign("HMAC", k.hm, enc.encode(path))).slice(0, 24);
  const r = await cacheFirst(new Request(new URL("c/" + name + ".bin", SCOPE).href));
  if (!r.ok) return new Response("", { status: r.status === 504 ? 504 : 404 });
  const buf = new Uint8Array(await r.arrayBuffer());
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, k.aes, buf.slice(12));
    const ext = path.split(".").pop().toLowerCase();
    return new Response(plain, { headers: { "Content-Type": TYPES[ext] || "application/octet-stream" } });
  } catch (e) {
    return nav ? Response.redirect(SCOPE.href + "?relock", 302) : new Response("", { status: 403 });
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;
  let rel = decodeURIComponent(url.pathname.slice(SCOPE.pathname.length));
  if (rel === "" || rel === "index.html") return e.respondWith(networkFirst(req));
  if (PLAIN.includes(rel) || rel.startsWith("c/")) return e.respondWith(cacheFirst(req));
  if (rel === "app.html") rel = "index.html";
  e.respondWith(decrypted(rel, req.mode === "navigate"));
});
