# 📋 Self-Hosted ToDo App

Eine selbstgehostete, datenschutzfreundliche ToDo-Listen-App – ohne Tracking, ohne Cloud-Abhängigkeit.

## 🚀 Status

**Phase 0 – Prototyp** · Alle Bausteine stehen auf **v0.9.7**: Web- & Mobile-Prototyp (klickbarer HTML-Prototyp, vollständig nutzbar) und Tauri-Desktop-App (WebView + SQLite).

| Feature | Status |
|---|---|
| Tasks anlegen / bearbeiten / löschen | ✅ v0.9.6 |
| Listen / Projekte (Farben + Symbole, Umbenennen, Duplizieren) | ✅ v0.9.6 |
| Priorität (Wichtig / Dringend) | ✅ v0.9.6 |
| Fälligkeitsdatum (inkl. Überfällig-Markierung, Quick-Buttons) | ✅ v0.9.6 |
| Wiederkehrende Aufgaben (täglich / wöchentlich / monatlich / n-Tage) | ✅ v0.9.7 |
| Beschreibungen, Unteraufgaben (zähler), Kommentare im Task-Dialog | ✅ v0.9.6 |
| Labels (farbig, filterbar, im Dialog wählbar) | ✅ v0.9.6 |
| Bulk-Editing („☑ Auswahl"-Modus, Strg+Klick) | ✅ v0.9.7 |
| Ansichten: Liste / Board / Kalender (Woche/Monat/Agenda) | ✅ v0.9.6 |
| 📱 Mobile-Prototyp (Material Design 3, eigenes Layout) | ✅ v0.9.7 |
| Demnächst-Ansicht, „Heute fällig", „Geplant", „Überfällig" | ✅ v0.9.6 |
| Suche & Filter (Offen / Erledigt / Alle, Prio, Label) | ✅ v0.9.6 |
| Drag & Drop Sortierung + resizebare Spalten | ✅ v0.9.6 |
| Dark Mode | ✅ v0.9.6 |
| localStorage-Persistenz | ✅ v0.9.6 |
| 🖥️ Tauri-Desktop-App (SQLite-Persistenz) | ✅ v0.9.7 |
| Single-User-Login | ⏳ Geplant (Backend-Chat #1) |
| Multi-User / API-Tokens | ⏳ Phase 2 |

## 🖥️ Prototyp ausprobieren

➡️ Live (GitHub Pages): https://mystery2310.github.io/selfhosted-todo-app/web/todo-prototyp.html
➡️ 📱 Mobile (Material Design 3): https://mystery2310.github.io/selfhosted-todo-app/web/mobile-prototyp.html

> **Mobile-Prototyp:** `web/mobile-prototyp.html` + `web/mobile.css` + `web/mobile.js` (bewusst getrennt vom Desktop-Prototyp).
> Material Design 3: Bottom-Navigation (Heute · Geplant · Projekte · Mehr), FAB, Bottom-Sheets,
> Task-Editor (Fälligkeit, Prio, Projekt, Labels, Wiederholung, Unteraufgaben, Beschreibung, Kommentare),
> Wischgesten (→ erledigen, ← löschen mit Undo), Bulk-Auswahl-Modus, Suche, Dark Mode.
> Daten: eigener localStorage-Key `todo-mobile-v1` (unabhängig vom Desktop-Prototyp).

Alternativ lokal:
1. Repo klonen
2. `web/todo-prototyp.html` im Browser öffnen – fertig. Kein Server nötig.

> Daten werden im Browser-localStorage gespeichert.

## 📦 Projektstruktur (seit v0.9.7)

```
todo-app/
├── web/          # Web-Prototypen: Desktop (todo-prototyp.html) + Mobile (mobile-prototyp.html)
│                 # + gemeinsame Kernlogik (shared.js)
├── src-tauri/    # Tauri-Desktop-App (Cargo-Workspace: todo-core + todo-tauri)
├── tests/        # Headless-Regressionstests (bash tests/run.sh)
├── scripts/      # Release-Helfer (bump-version.sh, build-appimage.sh)
├── .github/workflows/  # CI: bei v*-Tags automatisch AppImage-Build + GitHub-Release
├── docs/         # PROJECT.md (Projektspeicher) · ARCHITEKTUR.md
└── index.html    # GitHub-Pages-Redirect auf web/
```

Die **Tauri-App** (`src-tauri/`) bettet dieselbe Desktop-Web-UI in ein natives Fenster (WebView)
und persistent den Zustand über eine IPC-Brücke in SQLite (`todo-core`).
Bauen: `cd src-tauri && cargo build --release` – Bundling (AppImage) mit `scripts/build-appimage.sh`
(voraus: `cargo install tauri-cli --locked`). Bei jedem `v*`-Tag baut GitHub Actions automatisch
ein AppImage und hängt es an die GitHub-Release an (`.github/workflows/release.yml`).
Der alte egui-Crate wurde mit v0.9.7 entfernt.

## ✅ Tests

```bash
bash tests/run.sh           # 25 Headless-UI-Tests + Versions-Konsistenz (benötigt Chromium + python3)
cd src-tauri && cargo test  # 6 Rust-Tests (todo-core)
```

Versionen aller Bausteine auf einmal ändern: `scripts/bump-version.sh X.Y.Z`.

## 🗺️ Roadmap & Projektstatus

Details, Offenes und Arbeitsregeln: **[`docs/PROJECT.md`](docs/PROJECT.md)**

```
Chat #0  ✅  Konzept, Datenmodell, API-Spec, Tech-Stack
Chat #1  ⏳  Backend/API (Node/Express, SQLite, Auth)
Chat #2  🔄  UI-Prototyp (läuft als HTML-Prototyp, v0.9.7)
Chat #3  ⏳  Docker & Deployment
Chat #4  ⏳  Polish & Phase 2
```

> Der HTML-Prototyp ist die aktuell laufende UI-Entwicklungsform (Chat #2).

## 🔧 Tech-Stack

| Layer | Technologie |
|---|---|
| Frontend | Web-Prototypen (Vanilla JS, kein Build) in `web/` |
| Desktop-GUI | Tauri-App (WebView + Rust-Core) in `src-tauri/` |
| Datenbank | SQLite (rusqlite, bundled) – geteilte Rust-Kernlogik `todo-core` |
| Backend (geplant) | Node.js + Express bzw. Rust/Axum (Chat #1, noch offen) |
| Auth (geplant) | JWT + bcrypt |
| Deployment (geplant) | Docker Compose |

> Hinweis: Die endgültige Backend-Entscheidung (Node vs. Rust) ist offen; `todo-core` ist als
> geteilte Datenmodell-Wahrheit für beide Wege vorbereitet.

## 📄 Lizenz

Noch keine Lizenz festgelegt.