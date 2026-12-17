/* Service Worker der Offline-Version (von build.py erzeugt – nicht von Hand ändern).
   Speichert alle Dateien für offline und entschlüsselt die Inhalte (c/*.bin) mit dem Schlüssel,
   den die Entsperr-Seite nach Eingabe des Passworts in IndexedDB ablegt. */
const VERSION = "113ae37811cf";
const CACHE = "ud-" + VERSION;
const PLAIN = ["fonts/2838067c68be.woff2", "fonts/34af753a0ef1.woff2", "fonts/993da50f9ceb.woff2", "fonts/bcf282a4303c.woff2", "fonts/fonts.css", "icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512.png", "index.html", "manifest.webmanifest"];
const ENC = ["c/057d8738585254dd086bd7a8.bin", "c/0b4d5e55e05eabb969037eee.bin", "c/0c479b6e97d37e59edc13bb5.bin", "c/0f6199b34352c3fbb3988a4e.bin", "c/1072be190dc7823b124c7270.bin", "c/16d03810ff5be8fcf3364df5.bin", "c/185be99846f9caaceff46f71.bin", "c/194a678e742fd11c12b6882b.bin", "c/1a266b704a4f0d21a7a610ee.bin", "c/20c577faa127849a7bcd0b41.bin", "c/21cebf638e2f506fa87d74b7.bin", "c/23cb5a1e021d79c108e0f5a7.bin", "c/2596f682e08272a88af10c9d.bin", "c/28016efcd9ccd93c92fa0767.bin", "c/29ed6721b552e5d3436b7c88.bin", "c/30e4ae744d2e7c48e9544989.bin", "c/366e2ff8c88089a093c9b308.bin", "c/3781efbef9508886af817330.bin", "c/37a713e419401d4a8049090e.bin", "c/4644a7f857641449af651286.bin", "c/4a9cfc13b02abc6baa63c593.bin", "c/4b75fbb7e6f2661a4b796cc8.bin", "c/4be7da4fb3306f44d03344a1.bin", "c/4cf52a52b63534c8584cd50b.bin", "c/4fa437567051159233a50403.bin", "c/5064a5a9ca99434ab31285a7.bin", "c/5163cbbb95632c44ae8b823a.bin", "c/527aa3ce59d0e7d03f3d5e6d.bin", "c/52ca75158ae4304e1262f904.bin", "c/53312bb725e5afee21df79f3.bin", "c/53630dae38e614b76c927754.bin", "c/53bf8ab70f962556d83e5584.bin", "c/54af657de6edce553c6b2efc.bin", "c/587b986fea5b5e342281731d.bin", "c/61eddbb3e0df2163326f65dd.bin", "c/640b035f3331711b893582a3.bin", "c/6616f2f95c125529472e55fe.bin", "c/6a208f98b44efaba653b8eb3.bin", "c/6d3435aaea9f4248a2b25d4d.bin", "c/6e88bb9ef33debefde1556b0.bin", "c/70077aee9cd9d875a11507b6.bin", "c/706a8e5dfc0c282c4f5663fd.bin", "c/72bc06c34aec1b9a6e82393d.bin", "c/740211053ae38a9c62645b7f.bin", "c/79dcff4e8ad23a6b1fa987c5.bin", "c/7a08d08e01df84b48f84a75c.bin", "c/81291af06c63a4a203f1573b.bin", "c/86efb883c5a5249202fe0771.bin", "c/891959602b9e308f73a2a569.bin", "c/8d21c0803364388c002e05bd.bin", "c/9520a79a445eeedba9298413.bin", "c/96626521701e6172c2aacc1a.bin", "c/98919c8307f0be4e17e75f35.bin", "c/9f50f512c4990e19006a5e00.bin", "c/9f8a0695d078c5118ac8175a.bin", "c/a0bdc5b00f0a34e77d348179.bin", "c/a1cb7730a7a95a7f0ad20bf0.bin", "c/a9af5a872b2057a773bb1812.bin", "c/abbb3e7a104435bfce2c768e.bin", "c/abf106d789b008528c52f361.bin", "c/b11b54451e2aa2d6611e4676.bin", "c/b25807e852c51b90e1421121.bin", "c/b6420fa44e16747b8432a827.bin", "c/b80c86b34d0016882a62ce34.bin", "c/ba49b27b3445fd19c39acbb2.bin", "c/bc12b5ddaaaaf9178a8e57c9.bin", "c/c4647380d8d7badcd7ab54f5.bin", "c/c553cac1ef53b724e03484f5.bin", "c/c650758199f3b952d3015cac.bin", "c/c78dc8f97fa5aca2aa5e6507.bin", "c/c9304b74553df36d9d0dd1b5.bin", "c/c9aa31cb310ff027714ed077.bin", "c/ccd11ef47576a324a4c76962.bin", "c/ccd298c106464ade9689d2ee.bin", "c/cce33a33c31b9a6f5725b2d9.bin", "c/d127cc7acf74702b68454cff.bin", "c/d1393dcd95cededbd5d96c59.bin", "c/d20c98ea676fdf30dc4aa422.bin", "c/d6130d890237fb1ab09a4e6f.bin", "c/e04d90234c284b040277c783.bin", "c/ea4de42b042275180e9fb889.bin", "c/f15a8e23223e9c3809751630.bin", "c/f4282d0a2f6796649ff51034.bin", "c/f47219f8f4732c56c17c8edb.bin", "c/f6620b85c7935771cd8d8f1c.bin", "c/fa07b9725389078493afea41.bin", "c/fe2283a2f9eb927b0234b3e7.bin"];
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
