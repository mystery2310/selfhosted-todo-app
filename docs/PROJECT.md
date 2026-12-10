# 📌 Projektdatei: Self-Hosted ToDo App

> **Diese Datei ist der zentrale Projektspeicher.** Jedes Chat-Modul (UI, Backend, Docker …) liest diese Datei zu Beginn und schreibt wichtige Ergebnisse hier wieder ein, damit der Kontext über Chats hinweg erhalten bleibt. (Ersatz für den Knappheitsproblem des Chat-Memory – der Memory ist voll, hier ist Platz.)

> **Arbeitsregeln:**
> - Änderungen immer **nur lokal** committen, **nie automatisch pushen** – auf explizite Bestätigung des Nutzers warten.
> - Vor dem Push: `git pull --rebase origin main`.
> - `export HOME=/home/mystery` vor gh/git-Befehlen.
> - UI-Tests & Änderungen **headless** verifizieren (chromium headless, `TMPDIR=/tmp/chrometmp`), Computer Use nur für echte Browser-Checks.

---

## 🚀 Aktueller Stand (10.12.2026)

| Bereich | Status |
|---|---|
| UI-Prototyp | **v0.9.7** – Fix-Release (Fehlerübersicht 09.12. + Code-Review-Fixes 10.12.), alle Features unten, live auf GitHub Pages |
| Architektur | ✅ Nachbesserungen 09.12.: `web/shared.js` (gemeinsame Kernlogik), Headless-Tests im Repo (`tests/run.sh`), CSP, Boot-Race-Schutz, Versionsskript – Details in ARCHITEKTUR.md §8 |
| Repo | mystery2310/selfhosted-todo-app, Branch `main`, README & Beschreibung aktuell |
| Backend/API | ⏳ Chat #1 – noch nicht gestartet |
| Docker/Deployment | ⏳ Chat #3 – geplant |

**Live-Prototyp:** https://mystery2310.github.io/selfhosted-todo-app/todo-prototyp.html

### UI-Features (implementiert im Prototyp)
- Listen/Projekte mit Farben **und Symbolen** (∅, #, ✓, ★, ❤, ⚡, ☀, 🏠, ✈, 🎯, 📁), Umbenennen, Duplizieren, ⋯-Menü
- Aufgaben: Titel, Beschreibung, Fälligkeit (inkl. Überfällig, Quick-Buttons Heute/Morgen/+1 Woche), Priorität (Wichtig/Dingend), Wiederholung (täglich/wöchentlich/monatlich/alle n Tage/Wochen, mit Wochentags-Wahl), Unteraufgaben mit Zähler, Kommentare
- **Quick-Add (natürliche Sprache):** `morgen 10:05 !2 @Arbeit #Rechnung` · explizite Daten `15.12.`/`15.12.26` · relative `in 3 taggen`/`+2`/`nächsten Montag` · `alle 3 wochen`/`jeden montag` – mit Live-Hints beim Tippen
- **Labels** farbig, filterbar, im Dialog wählbar, eigener Manage-Dialog
- **Bulk-Editing:** „☑ Auswahl"-Modus in der Toolbar, Strg/Cmd/Shift-Klick, Bulk-Leiste (Erledigt/Datum/Prio/Löschen)
- Ansichten: **Liste** (resizebare Spalten, Kopfzeilen-Sortierung), **Board**, **Kalender** (Woche/Monat/Agenda)
- Smart-Views: Inbox, Alle Aufgaben, Heute fällig, Geplant, Überfällig, Demnächst
- Suche, Filter (Offen/Erledigt/Alle, Prio, Label), Drag&Drop-Sortierung, Dark Mode
- Task-Dialog: Todoist-Layout (Checkbox+Titelzeile, Beschreibung, Unteraufgaben, Kommentare links; Meta rechts), Duplizieren/Löschen via ⋯

### Bekannte Haken/Fixes (bereits erledigt, aber Kontext)
- Auswahl-Modus brauchte **einen einzigen Klick-Handler** in `taskEl()` (zwei Handler toggle­ten sich doppelt → Button wirkte tot)
- `selection`/`selectMode` sind reiner UI-Zustand, **nicht** in localStorage persistieren

---

## 🗺️ Chat-Aufteilung

| # | Thema | Status |
|---|---|---|
| 0 | Konzept, Datenmodell, API-Spec, Tech-Stack | ✅ erledigt |
| 1 | Backend/API (Node/Express, SQLite, Auth, Tests) | ⏳ nächstes |
| 2 | Frontend/UI | 🔄 läuft als HTML-Prototyp (dieses Repo) |
| 3 | Docker & Deployment | ⏳ |
| 4 | Polish & Phase 2 | ⏳ |
| #RustGUI | Rust-Core + Desktop-App | ✅ todo-core + Tauri-App in `src-tauri/` (egui-Crate mit v0.9.7 entfernt) |

Reihenfolge: #1 → #4. **Neu:** Langfristig Rust-native GUI (z. B. Tauri) → Struktur ggf. anpassen.

---

## 📐 Konzept (Chat #0)

**MVP:** Tasks-CRUD, Listen, Fälligkeit & Priorität, Suche/Filter, Drag&Drop, Single-User-Login.
**Phase 2:** Multi-User, Tags/Labels, Kalender, API-Tokens, Dark Mode.
**Kein Scope:** Native Mobile App, Echtzeit-Kollaboration; Anhänge erst später.

### Datenmodell
```sql
lists(id, name, sort_order, color, symbol)
tasks(id, list_id FK, title, description, due_date, priority 0-3, completed, sort_order, timestamps)
users(id, username, password_hash)
-- Phase 2: tags, task_tags
```
Aktuelle Task-Felder im Prototyp (localStorage): `id, title, desc, listId, due, time, priority(0-2), labels[], subtasks[], comments[], done, order, repeat{every,n,weekdays?}, created`

### REST-API (geplant)
`/api/auth` · `/api/lists` · `/api/tasks` (Filter: `?list=&q=&due=`, Reorder-Endpoint)

### Tech-Stack (Vorschlag, nicht final)
React+Vite+Tailwind · Node/Express · SQLite (better-sqlite3/Drizzle) · JWT+bcrypt · Docker Compose · **GUI-Ziel: Rust-nativ (Tauri o. ä.)** → Stack-Entscheidung ggf. anpassen, falls der HTML/JS-Prototyp als Basis reicht.

---

## 📝 Offene Punkte / Nächste Schritte

1. **Auswahl-Button-Integration** (UI): Empfehlung = Hover-Checkboxen à la Todoist (kein Modus-Wechsel mehr); Alternativen: Button bleibt + Esc/Bulk-Aktion beenden Modus, ⋯-Menü, nur Tastatur. → Entscheidung offen.
2. **Vor Chat #1: Datenmodell-Abgleich** – Prototyp nutzt prio 0-2, Schema-Entwurf prio 0-3 (+users/tags): jetzt entscheiden, bevor das Backend fix ist. Danach ggf. Blob→strukturierte SQLite-Persistenz in der Tauri-App (ARCHITEKTUR.md §8).
3. **Chat #1: Backend/API** starten (Express, SQLite, Auth, Tests).
4. Testaufgabe „Computer-Use-Test liegt im Projekt „test" (vom Nutzer selbst angelegt, ggf. löschen).

---

## 🔄 Änderungslog (Kurzfassung)

| Datum | Änderung |
|---|---|
| 10.12.2026 | Code-Review-Fixes (v0.9.7): Desktop-Footer nicht mehr statisch „v0.8.3" (jetzt v0.9.7) und toter Fallback `v0.8.2` in `app.js` entfernt; Mobile: ungültige Inline-Transform der Auswahlleiste (`calc(-50% + negativpx)` = ungültiges CSS, wurde vom Browser verworfen) durch reine CSS-Zentrierung ersetzt; Bearbeiten-Speichern abgesichert (Task zwischenzeitlich gelöscht → TypeError); Export-Object-URL verzögert revoked (Download läuft sicher an) |
| 09.12.2026 | Quick-Add-Datumserweiterung (v0.9.7): explizite Daten (`15.12.`, `15.12.26`, optional `am`/`vom`; ohne Jahr → dieses Jahr, liegt es zurück → nächstes Jahr), relative Daten (`in 3 taggen`, `in 2 wochen`, `+2`, `nächsten Montag`); Parser-Robustheit: `Taggen` (Doppel-g) wird auch als Wiederholung erkannt, ungültige Zeiten/Daten (`31.02.`, `99:99`) verschwinden nicht mehr still aus dem Titel; +11 Tests (36/36 grün) |
| 09.12.2026 | AppImage-Build mitgebaut: `scripts/build-appimage.sh` (lokal, → `releases/`) + `.github/workflows/release.yml` (bei jedem `v*`-Tag automatisch: Rust-Tests → AppImage → GitHub-Release); Doku + bump-version.sh entsprechend aktualisiert |
| 09.12.2026 | Architektur-Nachbesserungen: gemeinsame Kernlogik in `web/shared.js` (Desktop+Mobile); Bugfixes `advanceRecurringTasks` (JS+Rust: Datum wurde nie auf heute/zukunft gezogen) und Rust `next_due` weekly (49-Tage-statt-7-Tage-Bug) + Subtask-Erbe bei Wiederholung; Boot-Race-Schutz (Lade-Overlay); CSP in beiden Prototypen + Tauri-Config; Headless-Tests im Repo (`tests/run.sh`: 25 UI + 6 Rust-Tests); `scripts/bump-version.sh` gegen Versions-Drift; Doku-Drift bereinigt |
| 09.12.2026 | v0.9.7 (Umbruch): Projekt nach `~/Projekte/todo-app` verschoben; Struktur `web/` (Mockups) + `src-tauri/` (todo-core + Tauri-App); egui-Crate entfernt; Versionen vereinheitlicht (Web/Mobile/Tauri/Core = v0.9.7); Git-Tag v0.9.7; Pages-Root-Redirect auf `web/` |
| 09.12.2026 | v0.9.7: Fix-Release – Quick-Add (Wochentage-Off-by-one, Uhrzeit-Padding, Prio-Clamp 0–2), „Geplant" = Todoist-Modell (datiert, heute+Zukunft; Ansicht = Zählung), Kalender-Erledigt-Toggle (1 Klick), Bulk-Undos (Datum/Prio/Wiederholung-Kopie entfernen), Mobile: „Erledigt"-Filter + Desktop-Wiederholungsmodell (neue Instanz + Undo, Monats-Overflow) + App-Dialoge statt confirm()/prompt(); Dead Code (quickAdd, Sheet-Stack) entfernt |
| 06.12.2026 | Rust-Workspace `rust/` aufgesetzt: todo-core (Datenmodell+SQLite+Tests) + todo-desktop (egui-GUI, Build 20 MB ELF); Details in rust/README.md |
| 06.12.2026 | Auswahl-Modus-Fix (doppelter Klick-Handler, Persistenz-Bug), README + Repo-Beschreibung auf v0.9.6/v0.9.7, GitHub-Pages-Homepage, docs/PROJECT.md angelegt |
| 05.12.2026 | v0.9.6: Task-Dialog-Layout (Todoist-Stil), Wiederholungs-Quick-Buttons, Auswahl-Modus, Checkbox/Avatar-Zentrierung, runde Ecken vereinheitlicht |
| früher | v0.8.x: Demnächst-Ansicht, Board/Labels/Subtasks, v0.9.7-Basis: wiederkehrende Aufgaben + Bulk-Editing |
