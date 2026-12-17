#!/usr/bin/env python3
"""Baut die passwortgeschützte Offline-Version (PWA) des Uni-Dashboards.

Ablauf bei einem Update:
    python3 -I build.py --zip ~/Downloads/uni-dashboard-quelle.zip   # neue Quelle übernehmen und bauen
    python3 -I build.py                                              # nur neu bauen aus src/
    node tools/test.mjs                                              # optional: Test in Chrome
    git add -A && git commit -m "Update" && git push

Eingabe:   src/       entpacktes Artifact (privat, nicht im Repo)
           private/   password.txt, content.key, seed.json (Startfortschritt) – privat, nicht im Repo
Ausgabe:   docs/      wird von GitHub Pages ausgeliefert. Öffentlich lesbar sind nur die Entsperr-Seite,
                      der Service Worker, Icons und Schriften. Alle Inhalte liegen AES-256-verschlüsselt
                      unter docs/c/ (auch die Dateinamen sind verschlüsselt).

Passwort ändern: private/password.txt bearbeiten und neu bauen (Geräte bleiben entsperrt).
"""
import argparse
import datetime as dt
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
OUT = ROOT / "docs"
OFF = ROOT / "offline"
PRIV = ROOT / "private"
ICONS = ROOT / "icons"
FONTS = ROOT / "vendor" / "fonts"


class BuildError(Exception):
    pass


# ---------------------------------------------------------------- Quelle
def import_zip(zip_path: Path) -> None:
    """Entpackt ein neues Quell-Zip und ersetzt src/ (nur wenn das Zip plausibel ist)."""
    with zipfile.ZipFile(zip_path) as z:
        names = z.namelist()
        for n in names:
            p = Path(n)
            if p.is_absolute() or ".." in p.parts:
                raise BuildError(f"Unsicherer Pfad im Zip: {n}")
        if "index.html" not in names:
            raise BuildError("Im Zip fehlt index.html")
        tmp = Path(tempfile.mkdtemp(prefix=".src-new-", dir=ROOT))
        z.extractall(tmp)
    if SRC.exists():
        shutil.rmtree(SRC)
    tmp.rename(SRC)
    print(f"Quelle übernommen: {zip_path} → src/ ({len(names)} Einträge)")


def source_stand() -> str:
    newest = max(p.stat().st_mtime for p in SRC.rglob("*") if p.is_file())
    return dt.datetime.fromtimestamp(newest).strftime("%d.%m.%Y")


# ---------------------------------------------------------------- index.html → app.html
def sub_once(html: str, old: str, new: str, label: str, regex: bool = False) -> str:
    n = len(re.findall(old, html, flags=re.S)) if regex else html.count(old)
    if n != 1:
        raise BuildError(f"Patch »{label}«: {n}× statt 1× gefunden – Quellcode hat sich geändert.")
    return re.sub(old, lambda _: new, html, flags=re.S) if regex else html.replace(old, new)


def patch_app(html: str, stand: str) -> str:
    """Minimale Anpassungen: alle Inhalte (Noten, Lernplan, BA, 4. Semester) bleiben erhalten."""
    steps = [
        (r'<link rel="preconnect" href="https://fonts\.googleapis\.com">\n<link href="https://fonts\.googleapis\.com/css2\?[^"]*" rel="stylesheet">',
         '<link rel="stylesheet" href="fonts/fonts.css">', "Google Fonts → lokal", True),
        ("</head>", "\n".join([
            '<link rel="manifest" href="manifest.webmanifest">',
            '<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">',
            '<meta name="apple-mobile-web-app-capable" content="yes">',
            '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
            '<meta name="apple-mobile-web-app-title" content="Uni-Dashboard">',
            '<meta name="theme-color" content="#6d3a8c">',
            "<style>\n" + (OFF / "inject.css").read_text("utf-8") + "</style>",
            "</head>"]), "PWA-Kopf", False),
        ("<script>\n{\nconst MODS=[", "<script>\n{\nconst OFFLINE=true;\nconst MODS=[", "OFFLINE-Schalter", False),
        # Funktionen, die nur auf claude.ai gehen, sauber aus
        ("function askShow(open,keep){", "function askShow(open,keep){if(OFFLINE)open=false;", "Frag Claude aus", False),
        ("async function getSample(){if(sampleFn!==undefined)", "async function getSample(){if(OFFLINE)return null;if(sampleFn!==undefined)", "KI-Bewertung aus", False),
        ("Danach Musterlösung vergleichen und Kernpunkte abhaken – oder Claude bewerten lassen.",
         "Danach Musterlösung vergleichen und Kernpunkte abhaken.", "Hinweis KI-Bewertung", False),
        ("async function initSync(){\n  try{",
         'async function initSync(){\n  if(OFFLINE){$("#syncnote").textContent="Fortschritt wird auf diesem Gerät gespeichert.";return}\n  try{', "Sync aus", False),
        # fehlende Folienbilder sauber ausblenden
        (""".replace(/<img /g,'<img loading="lazy" ')""", """.replace(/<img /g,'<img loading="lazy" onerror="this.remove()" ')""", "Bilder onerror", False),
        # Offline-Code (Badge, Abgleich, Sperren, Startstand, Service Worker)
        ("initSync();\n}\n</script>", "initSync();\n" + (OFF / "inject.js").read_text("utf-8").replace("__STAND__", stand) + "}\n</script>", "Offline-Code", False),
    ]
    for old, new, label, rx in steps:
        html = sub_once(html, old, new, label, rx)
    return html


# ---------------------------------------------------------------- Schriften lokal
def ensure_fonts() -> None:
    css = FONTS / "fonts.css"
    if css.exists():
        return
    print("Lade Schriften (einmalig) von Google Fonts …")
    FONTS.mkdir(parents=True, exist_ok=True)
    url = "https://fonts.googleapis.com/css2?family=Inter+Tight:wght@600;800&family=Inter:wght@400;500;600&display=swap"
    ua = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
    text = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": ua}), timeout=30).read().decode()
    blocks = re.findall(r"/\* ([\w-]+) \*/\s*(@font-face \{.*?\})", text, flags=re.S)
    out = []
    for sub, b in blocks:
        if sub not in ("latin", "latin-ext"):
            continue
        src = re.search(r"url\((https://fonts\.gstatic\.com/[^)]+\.woff2)\)", b).group(1)
        name = hashlib.sha256(src.encode()).hexdigest()[:12] + ".woff2"
        (FONTS / name).write_bytes(urllib.request.urlopen(src, timeout=30).read())
        out.append(b.replace(src, name))
    if not out:
        raise BuildError("Keine Schriften gefunden")
    css.write_text("\n".join(out) + "\n", "utf-8")


# ---------------------------------------------------------------- Prüfungen
def check_public(files: list[Path]) -> None:
    """Öffentlich lesbar dürfen nur Entsperr-Seite, SW, Manifest, Icons, Schriften und Chiffretexte sein."""
    allowed = re.compile(r"^(index\.html|sw\.js|manifest\.webmanifest|\.nojekyll|icons/[\w.-]+\.png|fonts/[\w.-]+\.(?:css|woff2)|c/[0-9a-f]{24}\.bin)$")
    bad = [str(p.relative_to(OUT)) for p in files if not allowed.match(p.relative_to(OUT).as_posix())]
    if bad:
        raise BuildError("Unverschlüsselte Inhalte in docs/: " + ", ".join(bad))
    forbidden = []
    rf = PRIV / "redact.json"
    if rf.exists():
        forbidden = json.loads(rf.read_text("utf-8")).get("forbidden", [])
    forbidden += [r"Lernskript", r"Klausur", r"Semester", r"Note \d", r"Bachelorarbeit"]
    for p in files:
        if p.suffix in {".html", ".js", ".webmanifest", ".css"}:
            t = p.read_text("utf-8")
            for pat in forbidden:
                m = re.search(pat, t)
                if m:
                    raise BuildError(f"{p.relative_to(OUT)} enthält »{m.group(0)}« im Klartext")
    probe = [b"Lernskript", b"Klausur", "Völkerrecht".encode(), b"Semester"]
    for p in files:
        if p.suffix == ".bin" and any(x in p.read_bytes() for x in probe):
            raise BuildError(f"{p.relative_to(OUT)} sieht unverschlüsselt aus")


# ---------------------------------------------------------------- Build
def build() -> None:
    if not (SRC / "index.html").exists():
        raise BuildError("src/index.html fehlt – erst mit --zip eine Quelle übernehmen.")
    for f in ("password.txt", "content.key"):
        if not (PRIV / f).exists():
            raise BuildError(f"private/{f} fehlt.")
    stand = source_stand()
    ensure_fonts()

    with tempfile.TemporaryDirectory(prefix="ud-plain-") as tmp:
        plain = Path(tmp)
        # 1) vollständige App im Klartext (nur temporär)
        (plain / "index.html").write_text(patch_app((SRC / "index.html").read_text("utf-8"), stand), "utf-8")
        for f in ("marked.min.js", "katex.min.js"):
            shutil.copy2(SRC / f, plain / f)
        shutil.copytree(SRC / "data", plain / "data")
        if (SRC / "img").is_dir():
            shutil.copytree(SRC / "img", plain / "img")
        if (PRIV / "seed.json").exists():
            json.loads((PRIV / "seed.json").read_text("utf-8"))
            shutil.copy2(PRIV / "seed.json", plain / "data" / "seed.json")
        n_plain = sum(1 for p in plain.rglob("*") if p.is_file())

        # 2) öffentlicher Teil
        if OUT.exists():
            shutil.rmtree(OUT)
        OUT.mkdir()
        shutil.copytree(FONTS, OUT / "fonts")
        shutil.copytree(ICONS, OUT / "icons")
        (OUT / ".nojekyll").write_text("")
        (OUT / "manifest.webmanifest").write_text(json.dumps({
            "name": "Uni-Dashboard", "short_name": "Uni-Dashboard", "lang": "de",
            "start_url": "./", "scope": "./", "display": "standalone",
            "background_color": "#ffffff", "theme_color": "#6d3a8c",
            "icons": [
                {"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
                {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
                {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
            ],
        }, ensure_ascii=False, indent=1), "utf-8")

        # 3) verschlüsseln
        r = subprocess.run(["node", str(OFF / "encrypt.mjs"), str(plain), str(OUT), str(PRIV)], capture_output=True, text=True)
        if r.returncode:
            raise BuildError("Verschlüsselung fehlgeschlagen:\n" + r.stderr)
        res = json.loads(r.stdout)
        if len(res["files"]) != n_plain:
            raise BuildError("Nicht alle Dateien verschlüsselt")

    (OUT / "index.html").write_text((OFF / "loader.html").read_text("utf-8").replace("__WRAP__", json.dumps(res["wrap"])), "utf-8")

    # 4) Service Worker mit Precache-Liste und Versions-Hash
    files = sorted(p for p in OUT.rglob("*") if p.is_file() and p.name != "sw.js")
    h = hashlib.sha256()
    for p in files:
        h.update(p.relative_to(OUT).as_posix().encode())
        h.update(p.read_bytes())
    version = h.hexdigest()[:12]
    rels = [p.relative_to(OUT).as_posix() for p in files if p.name != ".nojekyll"]
    sw = (OFF / "sw.template.js").read_text("utf-8").replace("__VERSION__", version)
    sw = sw.replace("__PLAIN__", json.dumps([x for x in rels if not x.startswith("c/")]))
    sw = sw.replace("__ENC__", json.dumps([x for x in rels if x.startswith("c/")]))
    (OUT / "sw.js").write_text(sw, "utf-8")

    check_public(sorted(p for p in OUT.rglob("*") if p.is_file()))
    size = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file()) / 1e6
    print(f"Fertig: docs/ · {n_plain} Dateien verschlüsselt · {size:.1f} MB · Stand {stand} · Version {version}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--zip", type=Path, help="neues Quell-Zip übernehmen (ersetzt src/)")
    a = ap.parse_args()
    try:
        if a.zip:
            import_zip(a.zip.expanduser())
        build()
    except BuildError as e:
        print("FEHLER:", e, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
