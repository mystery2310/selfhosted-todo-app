#!/usr/bin/env bash
# Setzt die Version für ALLE Bausteine auf einmal – keine Drift mehr.
#
# Usage: scripts/bump-version.sh X.Y.Z   (z. B. scripts/bump-version.sh 0.9.8)
#
# Ändert:  web/app.js + web/mobile.js        (window.APP_VERSION)
#          src-tauri/crates/core/Cargo.toml   (todo-core)
#          src-tauri/crates/tauri/Cargo.toml  (todo-tauri)
#          src-tauri/crates/tauri/tauri.conf.json
# Danach:  Changelog in docs/PROJECT.md ergänzen, commiten, taggen:
#          git tag -a v<X.Y.Z> -m "v<X.Y.Z> – <Kurzbeschreibung>"
# Hinweis: src-tauri/Cargo.lock wird beim nächsten cargo-Build aktualisiert.
set -euo pipefail
V="${1:?Usage: scripts/bump-version.sh X.Y.Z}"
cd "$(dirname "$0")/.."
[[ "$V" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Format erwartet: X.Y.Z (z. B. 0.9.8)" >&2; exit 1; }

sed -i -E "s/^window\.APP_VERSION = \"v[0-9.]+\";/window.APP_VERSION = \"v$V\";/" web/app.js web/mobile.js
sed -i -E "s/^version = \"[0-9.]+\"$/version = \"$V\"/" src-tauri/crates/core/Cargo.toml src-tauri/crates/tauri/Cargo.toml
sed -i -E "s/\"version\": \"[0-9.]+\"/\"version\": \"$V\"/" src-tauri/crates/tauri/tauri.conf.json

echo "Version auf v$V gesetzt:"
echo "  web/app.js, web/mobile.js, crates/core, crates/tauri, tauri.conf.json"
echo "Nächste Schritte: docs/PROJECT.md-Changelog ergänzen → commiten → git tag -a v$V"
echo "Kontrolle: bash tests/run.sh"
echo "AppImage: scripts/build-appimage.sh (lokal) – bei Tag-Push bauen die GitHub Actions automatisch (siehe .github/workflows/release.yml)"