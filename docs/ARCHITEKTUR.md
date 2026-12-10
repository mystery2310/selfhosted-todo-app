# ARCHITEKTUR.md – Self-Hosted ToDo App

> **Technische Referenz für KI-Coding-Tools (opencode etc.) und Entwickler.**
> Lies dieses File **zusammen mit `docs/PROJECT.md`** (Projektgeschichte, Konzept, Arbeitsregeln).
> Stand: 2026-12-10 · Sprache des Projekts: Deutsch · Alle Code-Kommentare: Deutsch.

---

## 1. Repo & Arbeitsweise (WICHTIGSTE REGELN FIRST)

| Fact | Wert |
|---|---|
| GitHub-Repo | `https://github.com/mystery2310/selfhosted-todo-app.git` (Branch `main`) |
| Arbeitskopie | **Dieser Ordner** (`~/Projekte/todo-app`, verschoben am 09.12.2026 von `…/sandbox/todo-app`) – HIER arbeiten |
| Letzter lokaler Commit | v0.9.8-Stand (Erinnerungen, Einstellungs-Menü, Gespeicherte Filter, Bugfixes) – Details in `git log` |
| Nicht gepusht | Kompletter v0.9.8-Stand vs. `origin/main` (v0.9.7) – bleibt lokal bis zur expliziten Bestätigung; Tag `v0.9.8` erst danach |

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
| 1 | **Desktop-Web-Prototyp** | `web/todo-prototyp.html`, `web/app.js`, `web/events.js`, `web/app.css` | Vanilla JS, kein Build, localStorage | v0.9.8, reifer Stand, Feature-Referenz |
| 2 | **Mobile-Web-Prototyp** | `web/mobile-prototyp.html`, `web/mobile.js`, `web/mobile.css` | Vanilla JS, Material Design 3, eigener Storage-Key | v0.9.8 |
| – | **Gemeinsame Kernlogik** | `web/shared.js` (IDs, Datums-Helper, Repeat-Normalisierung, `nextDueDate`, `repeatLabel`, `advanceRecurringTasks`, Reminder-Helfer) | Vanilla JS, klassisches Script (file://-tauglich) | Single Source of Truth für 1+2; Rust-Parität in todo-core |
| 3 | **Tauri-Desktop-App** | `src-tauri/` (Cargo-Workspace: `crates/core` + `crates/tauri`) | Rust, Tauri 2 (WebView), rusqlite (bundled) | v0.9.8, funktionsfähig |

Die Web-Prototypen sind die **Design- und Feature-Referenz**: Die Tauri-App bettet die Desktop-Web-UI direkt ein (WebView) und persistent den Zustand über eine IPC-Brücke in SQLite.
Gemeinsame Logik (IDs/Datum/Repeat) liegt seit v0.9.7 in `web/shared.js` – beide Prototypen laden sie als erstes `<script>`; die Demo-Seeds bleiben bewusst je Prototyp eigenständig.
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
| `time` | `time` | `"HH:MM"` oder null – **reines Anzeige-Feld** |
| `dueTime` | — | `"HH:MM"` oder null (nur Web, v0.9.8) – Uhrzeit der **Erinnerungsbasis** |
| `remindAt` | — | Minuten vor dem Termin (`0` = zum Termin, `null`/fehlt = keine Erinnerung; nur Web, v0.9.8) |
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
- **Implementierung:** Einmal in `web/shared.js` (`nextDueDate`, `advanceRecurringTasks`, `repeatLabel`) und gespiegelt in `todo-core` (`next_due`, `advance_recurring`, `toggle`). Parität wird durch Tests erzwungen: `tests/run.sh` (JS) + `cargo test` (Rust, inkl. weekly-n-1/n-2 und advance-Fälle).

### Erinnerungen (v0.9.8, nur Web)
- **Modell:** `task.dueTime` („HH:MM") ist die Erinnerungsbasis aus dem Editor – `reminderFireTime(task)` (shared.js) fällt auf `task.time` zurück (Quick-Add/Altbestand), damit auch alte Aufgaben erinnerbar sind. `task.remindAt` = Minuten vorher (`REMIND_OPTIONS`: 0/5/15/30/60/120/1440); `null`/fehlt = keine Erinnerung. Erledigte Tasks und fehlende/ungültige Zeiten → `null`.
- **Scheduler:** alle 30 s + ein Check direkt beim Start (events.js/mobile.js). Pro Task **und** pro Feuer-Zeitpunkt wird einmal gefeuert (Edit der Uhrzeit armt neu). Überfällige Erinnerungen feuern beim nächsten Check sofort.
- **Feuer-Liste:** eigener Storage-Key (`todo-reminders-fired-v1` Desktop / `todo-mobile-reminders-fired-v1` Mobile) als `{id, ft}[]` – nicht im State, damit State-Import/Export sie nicht versehentlich löscht.
- **Ausgabe:** Browser-Notification bei erlaubter Berechtigung, sonst Toast (Desktop) / Snackbar (Mobile) in der App. Global schaltet `state.remindersEnabled` (Default an, `!== false`-Check) ab.
- **Bewusste Grenze:** Erinnerungen feuern **nur, solange die App geöffnet ist** – kein Push-Dienst, kein Backend, kein Service-Worker.

### Quick-Add-Syntax (natürliche Sprache, `parseQuickAdd` in `web/app.js`)
```
Report @Arbeit #Report morgen !2 um 14:30 alle 3 wochen
→ Titel "Report", due morgen, Prio 2 (dringend), Projekt "Arbeit", Label "Report", Zeit 14:30, Wiederholung "Alle 3 Wochen"
```
- **Daten:** `heute`/`morgen`/`übermorgen` (+ englische Varianten) · nackte Wochentage (`freitag` → nächsten Freitag, strikt Zukunft) ·
  `nächsten Montag` · relativ `in 3 taggen`/`in 2 wochen`/`in 1 monat` (Monate clamping-aware via `nextDueDate`) · `+2` (= in 2 Tagen) ·
  explizit `15.12.`/`15.12.26`/`15.12.2026`, optional mit `am`/`vom` — ohne Jahr → dieses Jahr, liegt es zurück → nächstes Jahr;
  Abgrenzung zur Uhrzeit: `15.12.` (Punkt dahinter) = Datum, `14.30` (ohne Punkt) = Uhrzeit. Ungültige Werte (`31.02.`, `99:99`) bleiben im Titel stehen.
- **Priorität:** `!1`/`!2`/`!3` (Clamp auf 0–2) oder `*1`/`*2`
- **Projekt:** `@Name` · **Label:** `#Name` (beides case-insensitive)
- **Wiederholung:** `alle 3 wochen`/`jeden montag`/`täglich`/`wöchentlich`/`monatlich` (`jährlich` → wird als monatlich gewertet; das Modell kennt kein jährlich)
- **Range:** relatives Datum > explizites Datum > heute/morgen > Wochentag (erste Übereinstimmung gewinnt). Tokens werden aus dem Titel entfernt; beim Tippen erscheinen Live-Hints (`renderQuickHints` in `events.js`).
- Die Rust-Seite hat **kein** Quick-Add-Parsing (`todo-core` = reines Datenmodell + Logik).

---

## 4. Desktop-Web-Prototyp (`todo-prototyp.html` + `app.js` + `events.js` + `app.css`)

- **Kein Build, kein Bundler, kein Framework.** Reines Vanilla-JS, direkt im Browser geöffnet.
- **Persistenz:** `localStorage` via `save()`/`STORAGE_KEY` in `app.js` (Demo-Seed bei leerem Storage).
- **Version im Footer:** `window.APP_VERSION` – für alle Bausteine konsistent gesetzt per `scripts/bump-version.sh` (Gleichheit geprüft durch `tests/run.sh`).

### Views (`state.mode`: `list` | `board` | `calendar`)
- **Liste:** Zeilen im Todoist-Stil (Checkbox | Titel | Beschreibung | ⚑ | Datum | Projekt | Labels), Spaltenbreiten resizebar (`state.colWidths`), Kopfzeilen-Sortierung (`state.sortCol`: prio/due/proj/labels/created, `state.sortDir`), Drag&Drop-Reorder (`el.draggable`, `dragId`), getrennte "Erledigt"-Sektion.
- **Board:** Spalten = Inbox + je eine Liste; Karten klickbar → Editor.
- **Kalender:** `state.calView` = Woche/Monat, Navigation über `state.calAnchor`.

### Features (Feature-Referenz für Rust-App)
- Quick-Add-Zeile mit Parsing (§3), Prio-Hints beim Tippen.
- **Bulk-Editing:** Auswahl-Modus (`state.selectMode`, `state.selection` – bewusst NICHT persistiert), Bulk-Leiste (Prio ändern, löschen, Liste zuweisen …).
- **Editor-Dialog** (`events.js`): Titel, Beschreibung, Datum (+Schnellwahl), Prio, Liste, Labels (mit Label-Verwaltung), **Unteraufgaben**, **Kommentare**, Wiederholung, **Erinnerung** (Uhrzeit + „X vorher"-Wahl, v0.9.8).
- **Projekt-Dialog:** Farbwähler + Symbol-Picker (`#symbolPicker`).
- Filter: `prioFilter`, `labelFilter`, Suche über Titel+Beschreibung.
- **Gespeicherte Filter (v0.9.8):** `state.filters[]` mit Momentaufnahme (view/chip/prio/label/sort/suche); Sidebar-Abschnitt unter „Meine Projekte" (`#filterNav`), „💾 Aktuellen Filter merken" (`#saveFilterBtn` → `#filterNameDialog`). Anwenden/Löschen mit Rückgängig-Toast; aktiver Filter (`activeFilterId`, reine UI-Variable, überlebt Reload NICHT) ist hervorgehoben; manuelles Ändern hebt die Markierung auf; gelöschtes Projekt/Label → Fallback + Toast.
- **Einstellungen (`#settingsDialog`, v0.9.8):** ⚙️ im Sidebar-Footer; Theme Hell/Dunkel/Automatisch, Erinnerungs-Schalter + Notification-Berechtigung, JSON-Export/Import/Demo-Reset, Info (Version + Storage-Key).
- **Theme-Modi (v0.9.8):** `light|dark|auto` in `todo-theme` (Default `auto`); `#themeBtn` zyklert durch die Modi, `applyTheme()` setzt `[data-theme]` per `matchMedia`-Fallback; im `auto`-Modus folgt die App dem System live.

### Code-Map `app.js` (Funktionen, ohne Zeilennummern – die driften)
`seedState`, `save` (localStorage + Tauri-Blob), `parseQuickAdd` (natürliche Spracherfassung: Daten/relative Daten/@Projekt/#Label/!Prio/Wiederholung – s. §3), `toggleTask` (Erzeugt nächste Wiederholungs-Instanz + Toast mit Undo, 6 s), `render` (View-Switching), `renderListBody`, `renderBoard`, `renderCalendar`, `renderSidebar` (inkl. `#filterNav`), `selectedTaskIds` (Bulk-Helfer), `addSavedFilter`/`applySavedFilter`/`deleteSavedFilter` (v0.9.8), `migrateState` (SCHEMA_VERSION-Hook für künftige Migrationen). **Gemeinsame Helfer (`uid`, Datums-Helper, `nextDueDate`, `repeatLabel`, `advanceRecurringTasks`, Wochentags-/Monats-Namen, Reminder-Helfer `reminderFireTime`/`remindLabel`/`checkReminders`) liegen in `shared.js`.** Test-/Debug-Hooks: `window.__todo` (u. a. `__todo.filters`, `__todo.remind`, `__todo.settings` – v0.9.8).

### Code-Map `events.js`
Editor auf/zu (`editingId`), Quick-Add-Hints + Submit (`renderQuickHints`; Parsing steckt in `app.js`), Bulk-Aktionen, Kommentare (`renderComments`), Projekt-Dialog inkl. Symbol-Picker, Label-Handling, Event-Delegation, `bootApp` (Lade-Overlay als Race-Schutz unter Tauri), Theme-Modi (`THEME_MODES`/`themeMode`/`applyTheme`), Erinnerungs-Scheduler (`REMIND_FIRED_KEY`, 30-s-Intervall + Start-Check), Einstellungs-Dialog (`syncSettingsUI`, Export/Import/Reset), Filter-Dialog-Verdrahtung (`#filterNameDialog`). **Neue-Aufgabe-Dialog:** Sammler `newTaskDraft` (`openNewTaskDialog` füllt ihn, `createTaskFromDraft` übernimmt u. a. `labels`) — damit Label-Chips im frischen Dialog an den künftigen Task schreiben (Fix 10.12.: chips liefen vorher ins Leere).

---

## 5. Mobile-Web-Prototyp (`mobile-prototyp.html` + `mobile.js` + `mobile.css`)

- **Absichtlich eigenständig** von `app.js`/`events.js` – Desktop-Prototyp bleibt unberührt.
- `window.APP_VERSION = "v0.9.8"` (wie Desktop, gesetzt per `scripts/bump-version.sh`) · `STORAGE_KEY = "todo-mobile-v1"` (eigener Speicher, Demo-Seed: Privat 🏠 / Arbeit 💼 / Urlaub 🏖️).
- **MD3-Shell:** Top AppBar, **Bottom-Nav** (`data-nav`) mit **3 Items**: Heute / Geplant / Projekte (v0.9.8: der „Mehr"-Tab entfällt). FAB "+" → Editor-Sheet; zusätzlich ⚙️-Button (`#settingsBtn`, FAB links unten über der Bottom-Nav, im Auswahl-Modus ausgeblendet) → **Einstellungen-Bottom-Sheet**.
- **Navigation:** `state.view` = `today` | `upcoming` | `projects` | `project:<id>`. Zurück-Button nur in Projekt-Detail.
- **Projekt anlegen:** „+ Neues Projekt" (`#newProjBtn`, nur im Projekte-View) → `appDialog` (Name) → `state.lists.push` mit Farbraum-Rotation (`PROJ_COLORS`) + Wechsel in den neuen Projekt-View (Fix 10.12.: öffnete vorher fälschlich den Task-Editor → Projekte anlegen war unmöglich).
- **Bottom Sheets** (MD3): generisches `openSheet`/`closeSheet` mit `stack` (Navigations-Historie); Task-Editor mit Due/Labels/Subtasks/Kommentaren/Erinnerung; Einstellungs-Sheet (`openSettingsSheet`). `appDialog` (z-index über dem Sheet) unterstützt Titel/Text/`input`/Bestätigungs-Labels/`danger` – u. a. für Filter-Namens-Eingabe und Demo-Reset.
- **Wischgesten** auf Task-Cards (`attachSwipe`, Touch-Events, Clamping ±96 px): **rechts > 64 px = erledigt toggle, links < −64 px = löschen**. Snackbar mit Undo bei Wiederholung.
- **Gespeicherte Filter (v0.9.8):** Abschnitt „Gespeicherte Filter" ganz oben im Projekte-View + „💾 Merken"-Button; Snapshot `{view, chip, prio, sort, search}` (Projekte als `project:<id>`); Anwenden/Löschen (✕) mit Rückgängig-Snackbar; gelöschtes Projekt → Fallback „Heute" + Hinweis; manuelles Ändern hebt `activeFilterId` auf (reine UI-Variable, überlebt Reload nicht).
- **Erinnerungen (v0.9.8):** wie Desktop (§3), nur mit Snackbar-Fallback statt Toast; Feuer-Liste unter `todo-mobile-reminders-fired-v1`.
- **Einstellungen-Sheet:** Theme Hell/Dunkel/Automatisch, Erinnerungs-Schalter (+ Berechtigungsstatus/Erlauben-Button), JSON-Export/Import/Demo-Reset, Info (Version + Storage-Key).
- Ripple-Effekt (MD3) per `pointerdown`-Delegation, Theme-Modi (`state.theme` kann `"auto"` annehmen; effektives Theme via `matchMedia`, `meta[name=theme-color]`: hell `#f3edf7` / dunkel `#141218`), Suche (ein-/ausblendbar), Filter-Chips, Bulk-Auswahl (`Set`).
- **Gemeinsame Logik:** `shared.js` (uid, Datums-Helper, `nextDueDate`, `repeatLabel`, Reminder-Helfer); `repeatT` ist ein Alias auf `repeatLabel`. Alt-Formen (`repeat` als String oder `{n}`-Objekt) werden via `normalizeRepeat` abwärtskompatibel normalisiert. Überfällige Wiederholer werden beim Laden nachgezogen (Semantik wie Desktop). Test-Hook: `window.__todo` (State, `advance()`, `repeatT`, u. a. `__todo.filters/remind/settings` – v0.9.8).
- **Unterschiede zu Desktop:** kein Board/Kalender; eigener MD3-Shell + Storage-Key. Kommentare ja.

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
- Rust-Tests: `cargo test` (6 Tests in core: Seed/Toggle, Wiederholung erzeugt nächste Instanz ohne Subtask-Erbe, Monats-Clamping, weekly n=1/n=2, advance-recurring ×2).
- **Historie:** Der ursprüngliche egui-Crate `crates/desktop` (Commits v0.10–v0.12) wurde mit v0.9.7 entfernt; die Desktop-App läuft jetzt über Tauri.

### 6.2 Build & Run
```bash
cd src-tauri
cargo build --release          # Binary: src-tauri/target/release/todo-tauri
cargo test                     # core-Tests
cargo run -p todo-tauri        # Entwicklungslauf (WebView-Fenster)
```
- **DB-Pfad:** `~/.local/share/todo-rust/tasks.sqlite`. Der App-Zustand liegt als JSON-Blob (`app`) in der DB; `build.rs` kopiert `web/todo-prototyp.html` (+ Assets) nach `dist/` (Tauri `frontendDist`).
- **Frischer Klon:** `cargo tauri build` prüft `frontendDist`, **bevor** es cargo startet – `dist/` gibt es dann noch nicht. Deshalb erzeugt `beforeBuildCommand` (tauri.conf.json) vorab `cargo build -p todo-tauri --release`, wodurch `build.rs` `dist/` (neu) erzeugt. Ohne `--locked` (Cargo.lock darf nach einem `bump-version.sh` vorübergehend hinken).
- **Bundling (AppImage):** `scripts/build-appimage.sh` → `releases/ToDo_<v>_amd64.AppImage`; bei `v*`-Tags automatisch via `.github/workflows/release.yml` (hängt an die GitHub-Release an). Voraussetzung: `cargo install tauri-cli --locked`. Hinweis AppImage-Permissions: gebündelte Dateien müssen für alle lesbar sein (appimagetool erzwingt ≥ 0644) – bei 0600er Dateien im Repo hilft `chmod o+r`.

### 6.3 `todo-core` (`crates/core/src/lib.rs`) – API-Überblick
- **Modelle:** `List`, `Label`, `Subtask`, `Repeat`, `Task` (alle `Serialize/Deserialize/Clone`; `Task` hashbt nur über `id`, weil `ord: f64` nicht hashbar ist).
- **Datums-Helfer:** `today()`, `date_to_str`, `parse_date`, `add_days`, `human_due`, `fmt_day`, `next_due(due, repeat)`.
  - `next_due`: daily = +n Tage · weekly = +7n Tage (optional nächster passender Wochentag, max. 40 Suche) · monthly = +n Monate mit **Clamping** (Schaltjahr-aware, 31.01. → 28./29.02).
- **`Store`:** `open(path)` (migrated + `advance_recurring()`!), `migrate()` (Tabellen `lists`, `labels`, `tasks`; `labels`/`subtasks`/`repeat` als JSON-TEXT-Spalten), `lists/add_list/rename_list/delete_list`, `labels/add_label`, `all_tasks/get_task/save_task/delete_task/add_task`, `toggle(id)` (erzeugt nächste Wiederholungs-Instanz bei `ord = max_ord + 1`), `advance_recurring()` (überfällige Wiederholer nachziehen), `is_empty`, `seed`.

### 6.4 `todo-tauri` (`crates/tauri/src/main.rs`) – App-Prinzip
- **Kein eigenes UI in Rust:** Das WebView lädt `dist/index.html` (= `web/todo-prototyp.html`); die gesamte Logik steckt in `web/app.js`/`web/events.js`.
- **IPC:** `web/bridge.js` ruft `window.__TAURI__.invoke` auf; `main.rs` stellt `load_state`/`save_state` bereit (gesamter App-State als JSON-Blob in SQLite, `Mutex<todo_core::Store>`).
- **Boot:** Die App startet sofort aus localStorage/Seed; der SQLite-State wird asynchron nachgeladen. **Race-Schutz:** Bis der State angewendet ist, blockiert ein leichtes Lade-Overlay die Bedienung (sonst könnten Nutzer-Edits im Lade-Fenster vom späten `initState()` überschrieben werden). Bei hängendem IPC verschwindet das Overlay nach 1,5 s – blockiert wird nie ewig (v0.8.3-Lektion; s. `bootApp()` in `web/events.js`).

### 6.5 Stand der Tauri-App (v0.9.8)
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

## 8. Tests, Tooling & Härtung (seit v0.9.7)

- **UI-Regressionstests:** `bash tests/run.sh` – Versions-Konsistenz-Check + 36 Headless-Tests beider Prototypen (Chromium über `http.server`). Harness: `tests/headless.html`. Umgebungsvariablen: `PORT`, `CHROMIUM`, `TMPDIR`.
- **CDP-Plausibilitäts-Suiten** (außerhalb des Repos, `~/…/todo-tests/`): `desktop.mjs` (50 Tests) + `mobile.mjs` (35 Tests) fahren die Prototypen über Chromium DevTools Protocol (Port 9222, `http.server` 8788, `TMPDIR=/tmp/chrometmp`); Zugriff auf Test-Hooks via `window.__todo`, da CSP kein `eval` erlaubt.
- **Rust-Tests:** `cd src-tauri && cargo test` – 6 Tests in todo-core (Seed/Toggle, Wiederholung ohne Subtask-Erbe, Monats-Clamping, weekly n=1/n=2, advance-recurring ×2).
- **Test-Hooks:** `window.__todo` in app.js/mobile.js (State-Zugriff, `advance()`, `repeatT`; seit v0.9.8 zusätzlich `__todo.filters` / `__todo.remind` / `__todo.settings` mit list/add/apply/del/active bzw. tick/fired/key bzw. open/close/setTheme/themeMode). nötig weil die CSP kein `eval` zulässt und const/let-Globals keine Window-Properties sind.
- **Version:** `scripts/bump-version.sh X.Y.Z` setzt alle 5 Stellen (app.js, mobile.js, 2× Cargo.toml, tauri.conf.json) auf einmal; `tests/run.sh` prüft die Gleichheit. Danach: PROJECT.md-Changelog + `git tag -a v<X.Y.Z>`.
- **AppImage-Build:** Lokal `scripts/build-appimage.sh` (→ `releases/ToDo_<v>_amd64.AppImage`, gitignored); automatisch bei jedem `v*`-Tag via `.github/workflows/release.yml` (GitHub Actions: Rust-Tests → Bundling → Anhängen an die GitHub-Release). Voraussetzung lokal: `cargo install tauri-cli --locked`.
- **CSP:** Beide Prototypen (Meta-Tag) + `tauri.conf.json` mit `script-src 'self'` (`'unsafe-inline'` nur für Styles, da JS style-Attribute setzt).
- **Schema-Version:** `SCHEMA_VERSION` + `migrateState()` (app.js) bzw. `state.schema` (mobile.js) als Hook für künftige Shape-Migrationen von localStorage/SQLite-Blob.
- **Bewusst vertagt:** Blob→strukturierte SQLite-Persistenz in der Tauri-App (todo-core-Tabellen werden von der App noch nicht genutzt – nur der `app`-Blob). Sinnvoll erst **vor Chat #1 (Backend)**, weil dann das Datenmodell feststeht (prio 0-2 im UI vs. 0-3 im Schema-Entwurf, users/tags).

---

## 9. Projekt-Historie & Chat-Struktur (Kurzform; Details in `docs/PROJECT.md`)

- Konzept **v0.1** (Chat #0): MVP = Task-CRUD, Listen, Fälligkeit, Prio, Suche/Filter, Drag&Drop, Single-User. Später: Multi-User, Tags, API-Tokens. **Keine native Mobile App** im Scope (Mobile-Prototyp ist Web/MD3, kein "App").
- Chat-Aufteilung: #0 Konzept · #1 Backend · #2 UI · #3 Docker · #4 Polish · #RustGUI (→ Rust-Core; egui-Setup mit v0.9.7 durch Tauri-App ersetzt).
- **Entscheidung offen:** Web-App vs. Tauri-Desktop-App als finale Form. Beide existieren als Prototypen.
- Datenmodell-Plan für Backend (noch NICHT umgesetzt, prio 0–3 + users/tags): `lists(id,name,sort)`, `tasks(id,list_id,title,desc,due,prio,completed,sort,ts)`, `users`, `tags+task_tags`; REST: `/api/auth`, `/api/lists`, `/api/tasks`.

---

## 10. Offene Punkte (Nächste Schritte)

1. **Push-Freigabe + Tag `v0.9.8`** für den v0.9.8-Stand (Erinnerungen, Einstellungs-Menü, Gespeicherte Filter, Bugfixes, Doku) – lokal committet, nur mit explizitem OK des Nutzers pushen (v0.9.7 ist bereits gepusht + released).
2. **Mobile-Prototyp Review** (Nutzer-testet `http://localhost:8788/web/mobile-prototyp.html`), dann evtl. Push.
3. **Backend** (Chat #1): REST-API + SQLite; **vorher Datenmodell-Abgleich** (prio 0-2 im UI vs. 0-3 im Schema-Entwurf, users/tags) – danach ggf. Blob→strukturierte Persistenz (§8).
4. **Docker-Image** (Chat #3): Web-Prototyp + Backend bündeln.
5. **Rust-Lücken** (§6.5) schließen, sobald Final-Entscheidung Rust vs. Web steht.

---

*Dieses File bei Architektur-Änderungen mitpflegen. Bei Widerspruch gilt: neuere Info in `docs/PROJECT.md` > dieses File > Memory.*