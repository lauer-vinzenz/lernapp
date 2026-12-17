// Verschlüsselt den fertigen App-Ordner für die Veröffentlichung.
// node offline/encrypt.mjs <klartext-ordner> <ausgabe-ordner> <private-ordner>
//
// - Inhaltsschlüssel K (32 Byte, private/content.key) verschlüsselt jede Datei mit AES-256-GCM.
// - Dateiname = HMAC-SHA256(K, Pfad) → c/<24 hex>.bin  (Pfade und Dateinamen bleiben geheim)
// - IV = HMAC(K, Pfad + Inhalts-Hash): gleiche Datei → gleicher Chiffretext (stabile Diffs),
//   unterschiedlicher Inhalt → anderer IV (kein IV-Wiederverwenden).
// - K wird mit dem Passwort verpackt: PBKDF2-SHA256 (600 000 Runden) → AES-GCM.
// Ausgabe auf stdout: {"wrap":{...},"files":["c/....bin",...]}
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";

const [plainDir, outDir, privDir] = process.argv.slice(2);
const { subtle } = globalThis.crypto;
const enc = new TextEncoder();
const b64 = (b) => Buffer.from(b).toString("base64");
const hex = (b) => Buffer.from(b).toString("hex");
const ITER = 600000;

const K = Buffer.from(readFileSync(join(privDir, "content.key"), "utf8").trim(), "base64");
if (K.length !== 32) throw new Error("content.key muss 32 Byte haben");
const password = readFileSync(join(privDir, "password.txt"), "utf8").trim();
if (password.length < 12) throw new Error("Passwort zu kurz");

const aes = await subtle.importKey("raw", K, "AES-GCM", false, ["encrypt"]);
const hmac = await subtle.importKey("raw", K, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);

// Passwort-Verpackung wiederverwenden, solange sich das Passwort nicht ändert
const wrapFile = join(privDir, "keywrap.json");
let wrap = existsSync(wrapFile) ? JSON.parse(readFileSync(wrapFile, "utf8")) : null;
const fp = async (salt) => hex(await subtle.digest("SHA-256", Buffer.concat([Buffer.from(salt, "base64"), enc.encode(password), K])));
if (!wrap || wrap.fp !== (await fp(wrap.salt))) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const base = await subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  const kek = await subtle.deriveKey({ name: "PBKDF2", salt, iterations: ITER, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const wrapped = await subtle.encrypt({ name: "AES-GCM", iv }, kek, K);
  wrap = { salt: b64(salt), iter: ITER, iv: b64(iv), wrapped: b64(wrapped) };
  wrap.fp = await fp(wrap.salt);
  writeFileSync(wrapFile, JSON.stringify(wrap, null, 1));
}

const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
mkdirSync(join(outDir, "c"), { recursive: true });
const files = [];
for (const f of walk(plainDir).sort()) {
  const rel = relative(plainDir, f).split(sep).join("/");
  const data = readFileSync(f);
  const name = hex(await subtle.sign("HMAC", hmac, enc.encode(rel))).slice(0, 24);
  const digest = hex(await subtle.digest("SHA-256", data));
  const iv = new Uint8Array(await subtle.sign("HMAC", hmac, enc.encode("iv\0" + rel + "\0" + digest))).slice(0, 12);
  const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, aes, data));
  writeFileSync(join(outDir, "c", name + ".bin"), Buffer.concat([iv, ct]));
  files.push("c/" + name + ".bin");
}
const { fp: _fp, ...pub } = wrap;
process.stdout.write(JSON.stringify({ wrap: pub, files }));
