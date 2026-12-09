# ARCHITEKTUR.md – Self-Hosted ToDo App

> **Technische Referenz für KI-Coding-Tools (opencode etc.) und Entwickler.**
> Lies dieses File **zusammen mit `docs/PROJECT.md`** (Projektgeschichte, Konzept, Arbeitsregeln).
> Stand: 2026-12-09 · Sprache des Projekts: Deutsch · Alle Code-Kommentare: Deutsch.

---

## 1. Repo & Arbeitsweise (WICHTIGSTE REGELN FIRST)

| Fact | Wert |
|---|---|
| GitHub-Repo | `https://github.com/mystery2310/selfhosted-todo-app.git` (Branch `main`) |
| Arbeitskopie | **Dieser Ordner** (`~/Projekte/todo-app`, verschoben am 09.12.2026 von `…/sandbox/todo-app`) – HIER arbeiten |
| Letzter lokaler Commit | v0.9.7-Stand (Umbruch `web/` + `src-tauri/`, egui-Crate entfernt) – Details in `git log` |
| Nicht gepusht | Kompletter v0.9.7-Stand inkl. Umbruch vs. `origin/main` – bleibt lokal bis zur expliziten Bestätigung |

**Harte Regeln für jeden Agenten:**
1. **NIEMALS automatisch pushen.** Änderungen bleiben lokal, bis der Nutzer es explizit bestätigt.
2. Vor `git`/`gh`-Befehlen: `export HOME=/home/mystery`.
3. Ergebnisse/Meilensteine in `docs/PROJECT.md` nachschreiben (zentraler Gedächtnisspeicher über Chats hinweg), technische Architektur hier.
4. UI-Test: `python3 -m http.server 8788` in diesem Ordner starten, Nutzer öffnet `http://localhost:8788/web/todo-prototyp.html` selbst. Fallback: Headless-Chromium mit `TMPDIR=/tmp/chrometmp`.
5. Antwortkultur: Deutsch, knochentrocken-freundlich, keine Überraschungs-Commits.

---

## 2. Die drei Bausteine (kein Build-System, kein Framework)

| # | Baustein | Dateien | Stack | Status |
|---|---|---|---|---|
| 1 | **Desktop-Web-Prototyp** | `web/todo-prototyp.html`, `web/app.js` (~1380 Z.), `web/events.js` (~1130 Z.), `web/app.css` | Vanilla JS, kein Build, localStorage | v0.9.7, reifer Stand, Feature-Referenz |
| 2 | **Mobile-Web-Prototyp** | `web/mobile-prototyp.html`, `web/mobile.js` (~780 Z.), `web/mobile.css` | Vanilla JS, Material Design 3, eigener Storage-Key | v0.9.7 |
| 3 | **Tauri-Desktop-App** | `src-tauri/` (Cargo-Workspace: `crates/core` + `crates/tauri`) | Rust, Tauri 2 (WebView), rusqlite (bundled) | v0.9.7, funktionsfähig |

Die Web-Prototypen sind die **Design- und Feature-Referenz**: Die Tauri-App bettet die Desktop-Web-UI direkt ein (WebView) und persistent den Zustand über eine IPC-Brücke in SQLite.
Zusätzlich im Repo: `docs/PROJECT.md`, `docs/ARCHITEKTUR.md`, `README.md`, `index.html` (Pages-Redirect auf `web/`).

---

## 3. Gemeinsames Domänenmodell (identisch in allen drei Bausteinen)

### Task
| Feld (JS) | Feld (Rust) | Typ/Bedeutung |
|---|---|---|
| `id` | `id` | String (JS: `uid()`, Rust: UUIDv4) |
| `title` | `title` | String |
| `desc` / `description` | `description` | String |
| `listId` / `list_id` | `list_id` | String/null – `null` = **Inbox** |
| `due` | `due` | `"YYYY-MM-DD"` oder null |
| `time` | `time` | `"HH:MM"` oder null |
| `priority` | `priority` | **0 = Keine/Normal, 1 = Wichtig (orange), 2 = Dringend (rot)** |
| `done` | `done` | bool |
| `order` / `ord` | `ord` | float – manuelle Reihenfolge (f64, Drag&Drop) |
| `created` | `created` | String |
| `labels` | `labels` | Array von Label-IDs |
| `subtasks` | `subtasks` | `{id, title, done}[]` |
| `comments` | — | `{id, text, ts}[]` – **nur Web, nicht in Rust** |
| `repeat` | `repeat` | s. Repeat unten |

### List (Projekt) & Label
- **List/Projekt:** `{id, name, color, symbol}` – `symbol` = Emoji/Glyph aus Symbol-Picker (● # ✓ ★ ☆ ❤ ⚡ ☀ 🏠 ✈ 🎯 …), Default `∅`.
- **Label:** `{id, name, color}` – frei vergebbar, farbiger Punkt.

### Repeat (Wiederholung)
```js
{ every: "daily" | "weekly" | "monthly", n: 1, weekdays?: [0..6] }  // 0 = Sonntag
```
- `n > 1` → "Alle n Tage/Wochen/Monate"; wöchentlich kann Wochentage haben.
- **Semantik (alle Bausteine gleich):** Erledigt man eine wiederkehrende Aufgabe, wird die **nächste Instanz als neue Aufgabe erzeugt** (Kopie, neuer Ordner-Wert, ohne Subtasks/Kommentare), das Original bleibt erledigt. Überfällige Wiederholer werden beim Start/Laden auf das nächste zukünftige Datum "nachgezogen" (Guard: max. 366 Iterationen).

### Prio-Syntax in Quick-Add (identisch Web + Rust)
```
Report morgen !2 #Arbeit
→ Titel "Report", due = morgen, Prio 2 (dringend), Projekt "Arbeit"
!heute | !morgen | !übermorgen   → Fälligkeit
!0 !1 !2  bzw. !!                → Prio (!! = 2/dringend)
#Projektname                     → List-Zuordnung (case-insensitive)
```
(Rust: `parse_quick_add` in `main.rs`; JS: Quick-Add-Parsing in `events.js`.)

---

## 4. Desktop-Web-Prototyp (`todo-prototyp.html` + `app.js` + `events.js` + `app.css`)

- **Kein Build, kein Bundler, kein Framework.** Reines Vanilla-JS, direkt im Browser geöffnet.
- **Persistenz:** `localStorage` via `save()`/`STORAGE_KEY` in `app.js` (Demo-Seed bei leerem Storage).
- **Version im Footer:** `window.APP_VERSION` (aktuell v0.9.7; GitHub-Stand: v0.9.6).

### Views (`state.mode`: `list` | `board` | `calendar`)
- **Liste:** Zeilen im Todoist-Stil (Checkbox | Titel | Beschreibung | ⚑ | Datum | Projekt | Labels), Spaltenbreiten resizebar (`state.colWidths`), Kopfzeilen-Sortierung (`state.sortCol`: prio/due/proj/labels/created, `state.sortDir`), Drag&Drop-Reorder (`el.draggable`, `dragId`), getrennte "Erledigt"-Sektion.
- **Board:** Spalten = Inbox + je eine Liste; Karten klickbar → Editor.
- **Kalender:** `state.calView` = Woche/Monat, Navigation über `state.calAnchor`.

### Features (Feature-Referenz für Rust-App)
- Quick-Add-Zeile mit Parsing (§3), Prio-Hints beim Tippen.
- **Bulk-Editing:** Auswahl-Modus (`state.selectMode`, `state.selection` – bewusst NICHT persistiert), Bulk-Leiste (Prio ändern, löschen, Liste zuweisen …).
- **Editor-Dialog** (`events.js`): Titel, Beschreibung, Datum (+Schnellwahl), Prio, Liste, Labels (mit Label-Verwaltung), **Unteraufgaben**, **Kommentare**, Wiederholung.
- **Projekt-Dialog:** Farbwähler + Symbol-Picker (`#symbolPicker`).
- Filter: `prioFilter`, `labelFilter`, Suche über Titel+Beschreibung.
- Dark Mode via `[data-theme="dark"]` auf `<html>`/`body`.

### Code-Map `app.js` (Funktionen, ohne Zeilennummern – die driften)
`seedState`, `save`, `advanceRecurringTasks`, `nextDueDate`, `toggleTask` (Erzeugt nächste Wiederholungs-Instanz + Toast mit Undo, 6 s), `render` (View-Switching), `renderListBody`, `renderBoard`, `renderCalendar`, `renderSidebar`, `selectedTaskIds` (Bulk-Helfer), Datum-Formatierung (`FULL_DAYS`, `MONTH_NAMES`, …).

### Code-Map `events.js`
Editor auf/zu (`editingId`), Quick-Add-Parsing + Hints, Bulk-Aktionen, Kommentare (`renderComments`), Projekt-Dialog inkl. Symbol-Picker, Label-Handling, Event-Delegation.

---

## 5. Mobile-Web-Prototyp (`mobile-prototyp.html` + `mobile.js` + `mobile.css`)

- **Absichtlich eigenständig** von `app.js`/`events.js` – Desktop-Prototyp bleibt unberührt.
- `window.APP_VERSION = "m-v1.0"` · `STORAGE_KEY = "todo-mobile-v1"` (eigener Speicher, Demo-Seed: Privat 🏠 / Arbeit 💼 / Urlaub 🏖️).
- **MD3-Shell:** Top AppBar, **Bottom-Nav** (`data-nav`): Heute / Geplant / Projekte / Mehr. FAB "+" → Editor-Sheet.
- **Navigation:** `state.view` = `today` | `upcoming` | `projects` | `project:<id>` | `more`. Zurück-Button nur in Projekt-Detail.
- **Bottom Sheets** (MD3): generisches `openSheet`/`closeSheet` mit `stack` (Navigations-Historie); Task-Editor mit Due/Labels/Subtasks/Kommentaren.
- **Wischgesten** auf Task-Cards (`attachSwipe`, Touch-Events, Clamping ±96 px): **rechts > 64 px = erledigt toggle, links < −64 px = löschen**. Snackbar mit Undo bei Wiederholung.
- Ripple-Effekt (MD3) per `pointerdown`-Delegation, Theme-Toggle (`state.theme`, `meta[name=theme-color]`: hell `#f3edf7` / dunkel `#141218`), Suche (ein-/ausblendbar), Filter-Chips, Bulk-Auswahl (`Set`), JSON-Export, Demo-Reset.
- **Unterschiede zu Desktop:** kein Board/Kalender; Wiederholung simpler (`repeat` als String oder `{n}`-Objekt); Kommentare ja.

---

## 6. Tauri-Desktop-App (`src-tauri/` – Cargo-Workspace)

### 6.1 Struktur & Dependencies
```
src-tauri/
├── Cargo.toml            # Workspace (Member: crates/core, crates/tauri)
├── crates/core/          # todo-core (lib)
│   └── src/lib.rs        #   Modelle, Datums-Helfer, SQLite-Store, Tests
└── crates/tauri/         # todo-tauri (bin)
    ├── build.rs          #   kopiert web/todo-prototyp.html + Assets → dist/
    └── src/main.rs       #   Tauri-App: load_state/save_state (Blob in SQLite)
```
- **core:** `chrono 0.4`, `rusqlite 0.43 (features=["bundled"])`, `serde/serde_json`, `uuid`. **Keine System-Dependencies** (SQLite kompiliert mit).
- **tauri:** `tauri 2`, `todo-core` (Pfad-Dependency), `tauri-build`. Das Frontend ist die Web-Prototyp-UI (WebView).
- Rust-Tests: `cargo test` (3 Tests in core: `seed_and_toggle`, `recurring_creates_next_instance`, `next_due_monthly_clamps`).
- **Historie:** Der ursprüngliche egui-Crate `crates/desktop` (Commits v0.10–v0.12) wurde mit v0.9.7 entfernt; die Desktop-App läuft jetzt über Tauri.

### 6.2 Build & Run
```bash
cd src-tauri
cargo build --release          # Binary: src-tauri/target/release/todo-tauri
cargo test                     # core-Tests
cargo run -p todo-tauri        # Entwicklungslauf (WebView-Fenster)
```
- **DB-Pfad:** `~/.local/share/todo-rust/tasks.sqlite`. Der App-Zustand liegt als JSON-Blob (`app`) in der DB; `build.rs` kopiert `web/todo-prototyp.html` (+ Assets) nach `dist/` (Tauri `frontendDist`).
- **Bundling** (AppImage/Deb): Tauri-CLI (`cargo install tauri-cli`) + `cargo tauri build`.

### 6.3 `todo-core` (`crates/core/src/lib.rs`) – API-Überblick
- **Modelle:** `List`, `Label`, `Subtask`, `Repeat`, `Task` (alle `Serialize/Deserialize/Clone`; `Task` hashbt nur über `id`, weil `ord: f64` nicht hashbar ist).
- **Datums-Helfer:** `today()`, `date_to_str`, `parse_date`, `add_days`, `human_due`, `fmt_day`, `next_due(due, repeat)`.
  - `next_due`: daily = +n Tage · weekly = +7n Tage (optional nächster passender Wochentag, max. 40 Suche) · monthly = +n Monate mit **Clamping** (Schaltjahr-aware, 31.01. → 28./29.02).
- **`Store`:** `open(path)` (migrated + `advance_recurring()`!), `migrate()` (Tabellen `lists`, `labels`, `tasks`; `labels`/`subtasks`/`repeat` als JSON-TEXT-Spalten), `lists/add_list/rename_list/delete_list`, `labels/add_label`, `all_tasks/get_task/save_task/delete_task/add_task`, `toggle(id)` (erzeugt nächste Wiederholungs-Instanz bei `ord = max_ord + 1`), `advance_recurring()` (überfällige Wiederholer nachziehen), `is_empty`, `seed`.

### 6.4 `todo-tauri` (`crates/tauri/src/main.rs`) – App-Prinzip
- **Kein eigenes UI in Rust:** Das WebView lädt `dist/index.html` (= `web/todo-prototyp.html`); die gesamte Logik steckt in `web/app.js`/`web/events.js`.
- **IPC:** `web/bridge.js` ruft `window.__TAURI__.invoke` auf; `main.rs` stellt `load_state`/`save_state` bereit (gesamter App-State als JSON-Blob in SQLite, `Mutex<todo_core::Store>`).
- **Boot:** Die App startet sofort aus localStorage/Seed; der SQLite-State wird asynchron nachgeladen (blockiert die Bedienung nie – s. `bootApp()` in `web/events.js`).

### 6.5 Stand der Tauri-App (v0.9.7)
- Die Desktop-Features sind die Web-UI selbst (WebView) → Feature-Parität mit dem Desktop-Prototyp.
- Persistenz: App-State als Blob in SQLite; `todo-core`-Tests decken Seed/Wiederholung/Monats-Clamping ab.
- **Offen:** Feingranulares Patching der Web-UI gegen echte SQLite-Tabellen (statt Blob), Tauri-Menü/Updater/Signierung, Integration des Mobile-Prototyps.

---

## 7. Design-System (gelten für ALLE Bausteine)

### Tokens (`app.css` `:root`, gespiegelt in Rust `Pal`)
| Token | Light | Dark |
|---|---|---|
| `--bg` | `#f4f4f5` | `#18181b` |
| `--panel` | `#ffffff` | `#212126` |
| `--border` | `#e4e4e7` | `#333338` |
| `--text` | `#18181b` | `#f4f4f5` |
| `--text-dim` | `#71717a` | `#a1a1aa` |
| `--accent` | `#4f46e5` | `#818cf8` |
| `--accent-soft` | `#eef2ff` | `#2a2a45` |
| `--danger` | `#ef4444` | (gleich) |
| `--warn` | `#f59e0b` | (gleich) |
| `--green` | `#10b981` | (gleich) |

### Rundungs-Regel (vom Nutzer festgelegt: "leicht abgerundet")
- **Buttons/Felder/Dropdowns: `--radius-sm: 8px`** – vereinheitlicht, keine stark abgerundeten Ecken mehr.
- Panels/Karten: `--radius: 12px` · Checkboxen: `--radius-check: 6px`.
- Tauri-App: nutzt dieselben CSS-Tokens über die WebView – keine eigenen Widget-Radien.
- **Button-Baseline** (eine Quelle der Wahrheit in `app.css`): font-size 13px, padding 7px 14px, 1px-Border `--border`, Radius 8px; Varianten `.ghost` (rahmenlos), `.primary` (Akzent, weiß, 600).
- Fokus nur per `:focus-visible` (2px-Akzent-Ring, `outline-offset: 2px`), nie OS-Outline.
- Prio-Farben konsistent: Wichtig `--warn` (orange), Dringend `--danger` (rot, Titel fett).

---

## 8. Projekt-Historie & Chat-Struktur (Kurzform; Details in `docs/PROJECT.md`)

- Konzept **v0.1** (Chat #0): MVP = Task-CRUD, Listen, Fälligkeit, Prio, Suche/Filter, Drag&Drop, Single-User. Später: Multi-User, Tags, API-Tokens. **Keine native Mobile App** im Scope (Mobile-Prototyp ist Web/MD3, kein "App").
- Chat-Aufteilung: #0 Konzept · #1 Backend · #2 UI · #3 Docker · #4 Polish · #RustGUI (→ Rust-Core; egui-Setup mit v0.9.7 durch Tauri-App ersetzt).
- **Entscheidung offen:** Web-App vs. Tauri-Desktop-App als finale Form. Beide existieren als Prototypen.
- Datenmodell-Plan für Backend (noch NICHT umgesetzt, prio 0–3 + users/tags): `lists(id,name,sort)`, `tasks(id,list_id,title,desc,due,prio,completed,sort,ts)`, `users`, `tags+task_tags`; REST: `/api/auth`, `/api/lists`, `/api/tasks`.

---

## 9. Offene Punkte (Nächste Schritte)

1. **Push-Freigabe** für lokalen Stand (v0.9.7 + Mobile + Rust) – nur mit explizitem OK des Nutzers.
2. **Mobile-Prototyp Review** (Nutzer-testet `http://localhost:8788/mobile-prototyp.html`), dann evtl. Push.
3. **Backend** (Chat #1): REST-API + SQLite nach Schema aus §8; Auth (Single-User → später Multi-User).
4. **Docker-Image** (Chat #3): Web-Prototyp + Backend bündeln.
5. **Rust-Lücken** (§6.5) schließen, sobald Final-Entscheidung Rust vs. Web steht.
6. `_zoomtb.html` entfernen (nicht referenziert).

---

*Dieses File bei Architektur-Änderungen mitpflegen. Bei Widerspruch gilt: neuere Info in `docs/PROJECT.md` > dieses File > Memory.*