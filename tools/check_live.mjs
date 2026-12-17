// Prüft die veröffentlichte Seite: node tools/check_live.mjs [url]
// Entsperrt die App in Chrome (headless), wartet auf „Offline bereit“ und zählt den Offline-Speicher.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const URL_ = process.argv[2] || "https://lauer-vinzenz.github.io/lernapp/";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DBG = 19334, CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = mkdtempSync(join(tmpdir(), "lernapp-live-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${DBG}`, `--user-data-dir=${join(tmp, "p")}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
let ws, id = 0, sid; const pend = new Map(); const errs = [];
const send = (method, params = {}, s = sid) => { const m = { id: ++id, method, params }; if (s) m.sessionId = s; ws.send(JSON.stringify(m)); return new Promise((r, j) => pend.set(m.id, { r, j })); };
const ev = async (e) => { const x = await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (x.exceptionDetails) throw new Error(x.exceptionDetails.text); return x.result.value; };
const until = async (e, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await ev(e); if (v) return v; } catch {} await sleep(250); } throw new Error("Timeout: " + e); };
let code = 1;
try {
  for (let i = 0; i < 50 && !ws; i++) { try { ws = new WebSocket((await (await fetch(`http://127.0.0.1:${DBG}/json/version`)).json()).webSocketDebuggerUrl); } catch { await sleep(200); } }
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { const p = pend.get(d.id); pend.delete(d.id); d.error ? p.j(new Error(d.error.message)) : p.r(d.result); }
    if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.exception?.description?.split("\n")[0]); });
  const { targetId } = await send("Target.createTarget", { url: "about:blank" }, null);
  ({ sessionId: sid } = await send("Target.attachToTarget", { targetId, flatten: true }, null));
  await send("Runtime.enable"); await send("Page.enable");
  await send("Page.navigate", { url: URL_ });
  const pw = readFileSync(join(ROOT, "private/password.txt"), "utf8").trim();
  await until("document.querySelector('#f')&&!document.querySelector('#f').hidden", 30000);
  await ev(`document.querySelector('#pw').value=${JSON.stringify(pw)};document.querySelector('#go').click()`);
  await until("location.pathname.endsWith('/app.html')&&document.querySelectorAll('#mods .mod').length===6", 90000);
  const st = await until("(document.querySelector('#swstat')||{}).textContent?.includes('Offline bereit')&&document.querySelector('#swstat').textContent", 60000);
  const cache = await ev("caches.keys().then(ks=>Promise.all(ks.map(k=>caches.open(k).then(c=>c.keys().then(x=>k+':'+x.length))))).then(a=>a.join(','))");
  const mods = await ev("document.querySelectorAll('#mods .mod').length");
  const swsrc = readFileSync(join(ROOT, "docs/sw.js"), "utf8");
  const local = swsrc.match(/VERSION = "(\w+)"/)[1], nFiles = ["PLAIN", "ENC"].reduce((a, n) => a + JSON.parse(swsrc.match(new RegExp(n + " = (\\[[\\s\\S]*?\\]);"))[1]).length, 0);
  console.log("Status:", st); console.log("Offline-Speicher:", cache, "| lokale Version:", local); console.log("Prüfungsmodule:", mods); console.log("Fehler:", errs.length ? errs : "keine");
  code = cache.includes("ud-" + local + ":" + nFiles) && mods === 6 && !errs.length ? 0 : 1;
} catch (e) { console.log("FEHLER:", e.message); }
finally { chrome.kill(); await sleep(800); try { rmSync(tmp, { recursive: true, force: true }); } catch {} process.exit(code); }
