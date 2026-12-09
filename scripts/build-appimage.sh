#!/usr/bin/env bash
# Baut das AppImage der Tauri-App für die aktuell eingestellte Version.
#
# Usage: scripts/build-appimage.sh
# Ergebnis: releases/ToDo_<version>_amd64.AppImage   (releases/ ist gitignored)
#
# Automatisch läuft das Gleiche bei jedem v*-Tag via .github/workflows/release.yml
# (Build auf GitHub + Anhängen an die GitHub-Release).
#
# Voraussetzungen:
#   - cargo-tauri:  cargo install tauri-cli --locked
#   - WebKitGTK-4.1-Dev-Bibliotheken (Linux): z. B. libwebkit2gtk-4.1-dev
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd)

V=$(grep -m1 '"version"' src-tauri/crates/tauri/tauri.conf.json | sed -E 's/.*"([0-9.]+)".*/\1/')
[ -n "$V" ] || { echo "FEHLT: Version in tauri.conf.json nicht gefunden" >&2; exit 1; }

command -v cargo-tauri >/dev/null || {
  echo "FEHLT: cargo-tauri – installieren mit: cargo install tauri-cli --locked" >&2
  exit 1
}

# Leichter Drift-Check: App-Version und Tauri-Config müssen übereinstimmen
V_JS=$(sed -nE 's/^window\.APP_VERSION = "v([0-9.]+)".*$/\1/p' web/app.js | head -1)
if [ -n "$V_JS" ] && [ "$V_JS" != "$V" ]; then
  echo "WARNUNG: web/app.js = v$V_JS ≠ tauri.conf.json = v$V" >&2
  echo "         Erst scripts/bump-version.sh $V ausführen?" >&2
fi

echo "Baue AppImage v$V (Das dauert beim ersten Mal einige Minuten)…"
( cd src-tauri/crates/tauri && cargo tauri build --bundles appimage )

ARTIFACT=$(ls -t src-tauri/target/release/bundle/appimage/*.AppImage 2>/dev/null | head -1)
[ -n "$ARTIFACT" ] || { echo "FEHLT: kein AppImage im Bundler-Output gefunden" >&2; exit 1; }

mkdir -p releases
DEST="releases/ToDo_${V}_amd64.AppImage"
cp "$ARTIFACT" "$DEST"
chmod +x "$DEST"

echo
echo "Fertig: $ROOT/$DEST"
echo "Testen: $DEST  (braucht libfuse2 bzw. AppImage-Laufzeitumgebung)"