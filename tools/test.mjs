// End-to-End-Test der passwortgeschützten Offline-Version: node tools/test.mjs [screenshot-ordner]
// Startet einen lokalen Server unter /lernapp/, entsperrt die App in Chrome (headless), wartet auf den
// Service Worker, beendet dann den Server und prüft alle Funktionen offline.
import { spawn } from "node:child_process";
import { mkdtempSync, cpSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS = process.argv[2] || null;
const PORT = 18765, DBG = 19333, BASE = `http://127.0.0.1:${PORT}/lernapp/`;
const PW = readFileSync(join(ROOT, "private/password.txt"), "utf8").trim();
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [], errors = [];
const ok = (name, cond, info = "") => { results.push({ name, ok: !!cond }); console.log((cond ? "✓ " : "✗ ") + name + (info ? " – " + info : "")); };

for (const port of [PORT, DBG]) {
  if (await fetch(`http://127.0.0.1:${port}/`).then(() => true).catch(() => false)) { console.error(`Port ${port} ist belegt – Test abgebrochen.`); process.exit(2); }
}
const tmp = mkdtempSync(join(tmpdir(), "lernapp-test-"));
cpSync(join(ROOT, "docs"), join(tmp, "lernapp"), { recursive: true });
const server = spawn("python3", ["-I", "-m", "http.server", String(PORT), "--bind", "127.0.0.1", "--directory", tmp], { stdio: "ignore" });
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${DBG}`, `--user-data-dir=${join(tmp, "prof")}`, "--no-first-run", "--window-size=1440,900", "about:blank"], { stdio: "ignore" });
const cleanup = async () => { try { server.kill(); } catch {} try { chrome.kill(); } catch {} await sleep(800); try { rmSync(tmp, { recursive: true, force: true }); } catch {} };

let ws, id = 0, sid = null;
const pending = new Map();
function send(method, params = {}, session = sid) {
  const msg = { id: ++id, method, params }; if (session) msg.sessionId = session;
  ws.send(JSON.stringify(msg));
  return new Promise((res, rej) => pending.set(msg.id, { res, rej }));
}
async function ev(expr) {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error("Eval: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}
async function until(expr, ms = 15000, label = expr) {
  const t = Date.now();
  while (Date.now() - t < ms) { try { const v = await ev(expr); if (v) return v; } catch {} await sleep(150); }
  throw new Error("Timeout: " + label);
}
async function go(url) { await send("Page.navigate", { url }); await sleep(400); await until("document.readyState==='complete'"); await sleep(300); }
async function shot(name) { if (!SHOTS) return; const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(SHOTS, name + ".png"), Buffer.from(r.data, "base64")); }
const click = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return false;e.click();return true})()`);
const text = () => ev("document.body.innerText");
const inApp = "location.pathname.endsWith('/app.html')&&document.querySelectorAll('#mods .mod').length===6";
async function login(pw) { await until("document.querySelector('#f')&&!document.querySelector('#f').hidden", 15000, "Passwortfeld");
  await ev(`document.querySelector('#pw').value=${JSON.stringify(pw)}`); await click("#go"); }

try {
  for (let i = 0; i < 50 && !ws; i++) { try { ws = new WebSocket((await (await fetch(`http://127.0.0.1:${DBG}/json/version`)).json()).webSocketDebuggerUrl); } catch { await sleep(200); } }
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  ws.addEventListener("message", (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); return; }
    if (d.method === "Runtime.exceptionThrown") errors.push("Exception: " + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).split("\n")[0]);
    if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push("console.error: " + d.params.args.map((a) => a.value ?? a.description).join(" "));
    if (d.method === "Log.entryAdded" && d.params.entry.level === "error") errors.push("Log: " + d.params.entry.text + " " + (d.params.entry.url || ""));
  });
  const { targetId } = await send("Target.createTarget", { url: "about:blank" }, null);
  ({ sessionId: sid } = await send("Target.attachToTarget", { targetId, flatten: true }, null));
  await send("Runtime.enable"); await send("Log.enable"); await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  // ---------- Zugriff ohne Passwort
  await go(BASE + "app.html");
  await sleep(1500);
  ok("Ohne Passwort keine Inhalte (app.html)", await ev("document.querySelectorAll('#mods').length===0"));
  await go(BASE);
  await shot("0-entsperren");
  await login("falsches passwort hier");
  await until("document.querySelector('#msg').textContent.includes('Falsch')", 20000, "Fehlermeldung");
  ok("Falsches Passwort wird abgelehnt", true);

  // ---------- entsperren (online)
  await login(PW);
  await until(inApp, 60000, "App nach Entsperren");
  ok("Richtiges Passwort öffnet die App", true);
  await until("(document.querySelector('#swstat')||{}).textContent?.includes('Offline bereit')", 30000, "Offline bereit");
  ok("„Offline bereit“ angezeigt", true);
  await go(BASE);
  await until(inApp, 15000, "Direktstart");
  ok("Erneuter Start ohne Passwort (Gerät bleibt entsperrt)", true);

  // ---------- echt offline
  server.kill(); await sleep(500);
  await send("Network.enable"); await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await go(BASE);
  await until(inApp, 15000, "App offline");
  ok("App startet offline", true);
  await sleep(800);
  const t0 = await text();
  ok("Notenschnitt sichtbar", /Notenschnitt/.test(t0));
  ok("Schrift Inter offline", await ev("document.fonts.ready.then(()=>document.fonts.check('600 16px Inter'))"));
  const seeded = await ev("(()=>{const e=JSON.parse(localStorage.getItem('pt26_evg')||'{}'),v=JSON.parse(localStorage.getItem('pt26_vr')||'{}'),p=JSON.parse(localStorage.getItem('pt26_pt')||'{}');return [Object.values(e.topics||{}).filter(x=>x>0).length,Object.values(v.topics||{}).filter(x=>x>0).length,Object.keys(p.box||{}).length]})()");
  ok("Online-Fortschritt übernommen (EVG 15, VR 4 Themen, PT 3 Karten)", seeded[0] >= 15 && seeded[1] >= 4 && seeded[2] >= 3, seeded.join("/"));
  await shot("1-dashboard");
  for (const [h, re] of [["sem1", /Semesterschnitt/], ["sem2", /Semesterschnitt/], ["sem4", /Pflichtmodule/], ["ba", /Arbeitstitel|Schiene/]]) {
    await ev(`location.hash=${JSON.stringify(h)}`); await sleep(1200);
    ok(`#${h}: vollständige Daten`, re.test(await text()));
  }
  await shot("2-ba");

  // ---------- Module
  await ev("location.hash='pt'"); await until("document.querySelectorAll('#md h2').length>3", 15000, "PT");
  ok("Lernskript PT", true);
  ok("Lernplan in der Seitenleiste", await ev("document.querySelectorAll('#planlist .planrow').length>=0&&getComputedStyle(document.querySelector('#planlist')).display!=='none'"));
  ok("Kein „Frag Claude“", await ev("getComputedStyle(document.querySelector('#askfab')).display==='none'"));
  await click('.tab[data-t="memo"]'); await until("document.querySelector('#flip')"); await click("#flip"); await until("document.querySelector('#yes')"); await click("#yes"); await sleep(300);
  ok("Karteikarte", await ev("Object.keys(JSON.parse(localStorage.getItem('pt26_pt')).box).length>=4"));
  await click('.tab[data-t="exam"]'); await until("document.querySelector('#reveal')"); await click("#reveal"); await until("document.querySelector('.kp input')"); await click(".kp input"); await click("#esave"); await sleep(300);
  ok("Klausurfrage", await ev("Object.keys(JSON.parse(localStorage.getItem('pt26_pt')).exam).length>0"));
  await click('.tab[data-t="probe"]'); await until("document.querySelector('#pgo')"); await click("#pgo"); await sleep(1200);
  ok("Probeklausur", /^\d\d:\d\d$/.test(await ev("document.querySelector('#tm').textContent")));
  await click('.tab[data-t="lp"]'); await until("document.querySelector('#lpgo')", 15000, "Lernpfad");
  await click("#lpgo"); await until("document.querySelector('#lpnext')"); await click("#lpnext"); await until("document.querySelector('.lpopt')"); await click(".lpopt"); await sleep(300);
  ok("Interaktiv lernen", await ev("!!document.querySelector('.lpfb')"));
  await ev("location.hash='awl'"); await until("document.querySelectorAll('#md h2,#md h3').length>3", 15000, "AWL");
  await ev("document.querySelectorAll('#md img').forEach(i=>i.loading='eager')"); await sleep(2000);
  const awl = await ev("[...document.querySelectorAll('#md img')].map(i=>i.complete&&i.naturalWidth>0)");
  ok("Folienbilder (verschlüsselt) laden offline", awl.length > 0 && awl.every(Boolean), awl.filter(Boolean).length + "/" + awl.length);
  await ev("location.hash='fiwi'"); await until("document.querySelectorAll('#md h2,#md h3').length>3", 15000, "FIWI");
  await ev("document.querySelectorAll('#md img').forEach(i=>i.loading='eager')"); await sleep(2000);
  ok("Fehlende Bilder ausgeblendet", (await ev("[...document.querySelectorAll('#md img')].filter(i=>!(i.complete&&i.naturalWidth>0)).length")) === 0);
  await ev("location.hash='mm'"); await until("document.querySelectorAll('#md h2,#md h3').length>3", 15000, "MM");
  ok("Formeln (KaTeX)", (await ev("document.querySelectorAll('#md math').length")) > 0);
  ok("Frühere Module mit Note", /Note \d/.test(await ev("document.querySelector('#mm').textContent")));

  // ---------- Export / Import
  await ev("location.hash=''"); await sleep(600);
  await ev("navigator.clipboard.writeText=async t=>{window.__clip=t}"); await click("#pxcopy"); await sleep(300);
  const exp = JSON.parse(await ev("window.__clip||'null'"));
  ok("Export Format v1", exp && exp.v === 1 && exp.p && exp.p.evg);
  await click("#pxpaste"); await ev(`document.querySelector('#pxtext').value=${JSON.stringify(JSON.stringify({ v: 1, t: Date.now(), p: { ug: { box: { 0: 3 }, seen: { 0: Date.now() }, t: Date.now() } } }))}`); await click("#pxapply"); await sleep(300);
  ok("Import zusammengeführt", await ev("JSON.parse(localStorage.getItem('pt26_ug')).box[0]===3"));

  // ---------- iPhone
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await go(BASE); await until(inApp, 15000); await sleep(800); await shot("3-iphone");
  ok("iPhone ohne horizontales Scrollen", await ev("document.documentElement.scrollWidth<=innerWidth+1"));

  // ---------- Sperren
  await ev("window.confirm=()=>true"); await click("#pxlock");
  await until("document.querySelector('#f')&&!document.querySelector('#f').hidden", 15000, "Sperre");
  await go(BASE + "app.html"); await sleep(1500);
  ok("Nach „Sperren“ ist das Passwort wieder nötig", await ev("!!document.querySelector('#pw')"));
  ok("Fortschritt bleibt nach dem Sperren erhalten", await ev("!!localStorage.getItem('pt26_evg')"));
} catch (e) {
  ok("Testlauf ohne Abbruch", false, e.message);
} finally {
  const relevant = errors.filter((e) => !/status of 40[134]|status of 50[34]|ERR_INTERNET_DISCONNECTED|favicon/.test(e));
  console.log("\nKonsolenfehler: " + (relevant.length ? "\n  " + [...new Set(relevant)].join("\n  ") : "keine") + ` (ignoriert: ${errors.length - relevant.length} erwartete 40x/50x, v. a. fehlende Bilder)`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} Prüfungen bestanden`);
  await cleanup();
  process.exit(failed || relevant.length ? 1 : 0);
}
