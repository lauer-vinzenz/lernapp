# Uni-Dashboard – Offline-Version

Prüfungstrainer (Lernskripte, Karteikarten, Klausurfragen, Probeklausur, interaktives Lernen) als
Progressive Web App. Läuft nach dem ersten Öffnen auch ohne Internet auf iPhone, iPad und Mac.

**App:** https://lauer-vinzenz.github.io/lernapp/

Die Inhalte sind **passwortgeschützt**: Alles liegt AES-256-verschlüsselt unter `docs/c/` (auch die
Dateinamen). Öffentlich lesbar sind nur die Entsperr-Seite, der Service Worker, Icons und Schriften.

## Installieren (iPhone/iPad)
1. Link in **Safari** öffnen, Passwort eingeben.
2. **Teilen → Zum Home-Bildschirm**.
3. App einmal mit Internet öffnen und warten, bis auf dem Dashboard „✓ Offline bereit“ steht.

Das Gerät bleibt danach entsperrt. „Auf diesem Gerät sperren“ (Dashboard) löscht den Schlüssel wieder.

## Fortschritt abgleichen
Der Fortschritt liegt nur auf dem jeweiligen Gerät. Auf dem Dashboard „Fortschritt kopieren“ und auf
dem anderen Gerät (oder im Online-Dashboard) „Fortschritt einfügen“. Beide Stände werden zusammengeführt.
Format: `{"v":1,"t":<ms>,"p":{"<modul>":{box,seen,exam,topics,hl,lp,dz,lq,t}}}`.

## Aktualisieren
```sh
python3 -I build.py --zip ~/Downloads/uni-dashboard-quelle.zip   # neue Quelle übernehmen + bauen
node tools/test.mjs                                              # optional: Offline-Test in Chrome
git add -A && git commit -m "Inhalte aktualisiert" && git push
```
Passwort ändern: `private/password.txt` bearbeiten und neu bauen (entsperrte Geräte bleiben entsperrt).

## Aufbau
- `src/` – entpacktes Artifact (privat, in `.gitignore`)
- `private/` – Passwort, Inhaltsschlüssel, Startfortschritt (privat, in `.gitignore` – gut aufbewahren!)
- `offline/` – `loader.html` (Entsperren), `encrypt.mjs`, `sw.template.js` (Offline + Entschlüsseln), `inject.js/.css`
- `icons/`, `vendor/fonts/` – App-Icons, lokale Schriften (Inter, OFL)
- `docs/` – Ausgabe für GitHub Pages
