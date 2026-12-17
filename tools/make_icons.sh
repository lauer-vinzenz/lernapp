#!/usr/bin/env bash
# Erzeugt die App-Icons (Monogramm "UD") mit Chrome im Headless-Modus.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
TMP="$(mktemp -d)"
cat > "$TMP/icon.html" <<'HTML'
<!doctype html><html><body style="margin:0">
<div style="width:512px;height:512px;background:#6d3a8c;display:flex;align-items:center;justify-content:center;
 font:800 210px/1 -apple-system,'SF Pro Display','Helvetica Neue',Arial,sans-serif;letter-spacing:-12px;color:#fff">UD</div>
<div style="position:absolute;left:0;right:0;top:404px;display:flex;justify-content:center;gap:0">
 <i style="width:40px;height:10px;background:#d9b45a"></i><i style="width:40px;height:10px;background:#b98ad6"></i><i style="width:40px;height:10px;background:#5fb3cf"></i><i style="width:40px;height:10px;background:#e5806b"></i><i style="width:40px;height:10px;background:#6fcb92"></i><i style="width:40px;height:10px;background:#7ea6e6"></i>
</div></body></html>
HTML
"$CHROME" --headless=new --disable-gpu --hide-scrollbars --user-data-dir="$TMP/prof" \
  --window-size=512,512 --screenshot="$ROOT/icons/icon-512.png" "file://$TMP/icon.html" >/dev/null 2>&1
sips -z 192 192 "$ROOT/icons/icon-512.png" --out "$ROOT/icons/icon-192.png" >/dev/null
sips -z 180 180 "$ROOT/icons/icon-512.png" --out "$ROOT/icons/apple-touch-icon.png" >/dev/null
rm -rf "$TMP"
sips -g pixelWidth -g pixelHeight "$ROOT"/icons/*.png | grep -v '^\s*$'
