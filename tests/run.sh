#!/usr/bin/env bash
# Regressionstests der ToDo-App – lokal ausführen: bash tests/run.sh
#
# 1) Versions-Konsistenz: alle Bausteine müssen dieselbe Version tragen
#    (gesetzt per scripts/bump-version.sh).
# 2) Headless-UI-Tests beider Web-Prototypen (tests/headless.html in
#    Chromium über http.server – wie der dokumentierte UI-Test-Weg).
#
# Exit-Code: 0 = alles grün, 1 = Fehler. Umgebungsvariablen:
#   PORT=8767  CHROMIUM=chromium  TMPDIR=/tmp/chrometmp
set -euo pipefail
cd "$(dirname "$0")/.."

fail() { echo "FAIL: $*" >&2; exit 1; }

# ---------- 1) Versions-Konsistenz ----------
ver_js() { sed -nE 's/^window\.APP_VERSION = "v([0-9.]+)".*$/\1/p' "$1" | head -1; }
ver_cargo() { sed -nE 's/^version = "([0-9.]+)"$/\1/p' "$1" | head -1; }
V_APP=$(ver_js web/app.js)
V_MOB=$(ver_js web/mobile.js)
V_CORE=$(ver_cargo src-tauri/crates/core/Cargo.toml)
V_TAURI=$(ver_cargo src-tauri/crates/tauri/Cargo.toml)
V_CONF=$(grep -m1 '"version"' src-tauri/crates/tauri/tauri.conf.json | sed -E 's/.*"([0-9.]+)".*/\1/')
[ -n "$V_APP" ] || fail "APP_VERSION in web/app.js nicht gefunden"
[ "$V_MOB" = "$V_APP" ] || fail "Version-Drift: web/mobile.js = $V_MOB, web/app.js = $V_APP"
[ "$V_CORE" = "$V_APP" ] || fail "Version-Drift: todo-core = $V_CORE, web/app.js = $V_APP"
[ "$V_TAURI" = "$V_APP" ] || fail "Version-Drift: todo-tauri = $V_TAURI, web/app.js = $V_APP"
[ "$V_CONF" = "$V_APP" ] || fail "Version-Drift: tauri.conf.json = $V_CONF, web/app.js = $V_APP"
echo "OK  Versions-Konsistenz: v$V_APP (app.js, mobile.js, 2x Cargo.toml, tauri.conf.json)"

# ---------- 2) Headless-UI-Tests ----------
PORT="${PORT:-8767}"
python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SRV=$!
trap 'kill "$SRV" 2>/dev/null || true' EXIT
for _ in $(seq 1 25); do
  python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:$PORT/tests/headless.html', timeout=1)" 2>/dev/null && break
  sleep 0.2
done

CHROMIUM="${CHROMIUM:-chromium}"
command -v "$CHROMIUM" >/dev/null || fail "chromium nicht gefunden (CHROMIUM=<pfad> setzen)"
export TMPDIR="${TMPDIR:-/tmp/chrometmp}"; mkdir -p "$TMPDIR"
DOM="$("$CHROMIUM" --headless=new --no-sandbox --disable-gpu --virtual-time-budget=25000 \
  --dump-dom "http://127.0.0.1:$PORT/tests/headless.html" 2>/dev/null)" || fail "Chromium-Lauf fehlgeschlagen"
OUT=$(printf '%s' "$DOM" | python3 -c '
import html, re, sys
m = re.search(r"<pre id=\"out\">(.*?)</pre>", sys.stdin.read(), re.S)
print(html.unescape(m.group(1)) if m else "")
')
[ -n "$OUT" ] || fail "Kein Test-Ergebnis erhalten (Harness-Lauf fehlgeschlagen?)"
echo "$OUT"
case "$OUT" in
  *", 0 FAIL ==") echo "OK  Alle Tests bestanden" ;;
  *) fail "Tests nicht grün (siehe Ausgabe oben)" ;;
esac