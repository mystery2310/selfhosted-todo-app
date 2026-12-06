# 📋 Self-Hosted ToDo App

Eine selbstgehostete, datenschutzfreundliche ToDo-Listen-App – ohne Tracking, ohne Cloud-Abhängigkeit.

## 🚀 Status

**Phase 0 – Prototyp** · Der UI-Prototyp ist aktuell bei **v0.9.6/v0.9.7** und als klickbarer HTML-Prototyp vollständig nutzbar (Listenansicht, Board, Kalender, Task-Dialog, Labels, Bulk-Editing).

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
| 📱 Mobile-Prototyp (Material Design 3, eigenes Layout) | ✅ v0.1 |
| Demnächst-Ansicht, „Heute fällig", „Geplant", „Überfällig" | ✅ v0.9.6 |
| Suche & Filter (Offen / Erledigt / Alle, Prio, Label) | ✅ v0.9.6 |
| Drag & Drop Sortierung + resizebare Spalten | ✅ v0.9.6 |
| Dark Mode | ✅ v0.9.6 |
| localStorage-Persistenz | ✅ v0.9.6 |
| Single-User-Login | ⏳ Geplant (Backend-Chat #1) |
| Multi-User / API-Tokens | ⏳ Phase 2 |

## 🖥️ Prototyp ausprobieren

➡️ Live (GitHub Pages): https://mystery2310.github.io/selfhosted-todo-app/todo-prototyp.html
➡️ 📱 Mobile (Material Design 3): https://mystery2310.github.io/selfhosted-todo-app/mobile-prototyp.html

> **Mobile-Prototyp:** `mobile-prototyp.html` + `mobile.css` + `mobile.js` (bewusst getrennt vom Desktop-Prototyp).
> Material Design 3: Bottom-Navigation (Heute · Geplant · Projekte · Mehr), FAB, Bottom-Sheets,
> Task-Editor (Fälligkeit, Prio, Projekt, Labels, Wiederholung, Unteraufgaben, Beschreibung, Kommentare),
> Wischgesten (→ erledigen, ← löschen mit Undo), Bulk-Auswahl-Modus, Suche, Dark Mode.
> Daten: eigener localStorage-Key `todo-mobile-v1` (unabhängig vom Desktop-Prototyp).

Alternativ lokal:
1. Repo klonen
2. `todo-prototyp.html` im Browser öffnen – fertig. Kein Server nötig.

> Daten werden im Browser-localStorage gespeichert.

## 🗺️ Roadmap & Projektstatus

Details, Offenes und Arbeitsregeln: **[`docs/PROJECT.md`](docs/PROJECT.md)**

```
Chat #0  ✅  Konzept, Datenmodell, API-Spec, Tech-Stack
Chat #1  ⏳  Backend/API (Node/Express, SQLite, Auth)
Chat #2  🔄  UI-Prototyp (läuft als HTML-Prototyp, v0.9.6/v0.9.7)
Chat #3  ⏳  Docker & Deployment
Chat #4  ⏳  Polish & Phase 2
```

> Der HTML-Prototyp ist die aktuell laufende UI-Entwicklungsform (Chat #2).

## 🔧 Geplanter Tech-Stack (noch nicht final)

| Layer | Technologie |
|---|---|
| Frontend | React + Vite + Tailwind CSS |
| Backend | Node.js + Express |
| Datenbank | SQLite (better-sqlite3 / Drizzle ORM) |
| Auth | JWT + bcrypt |
| Deployment | Docker Compose |
| GUI-Ziel (langfristig) | Rust-native (Tauri o. ä.) |

> Hinweis: Die endgültige GUI soll laut Projektfavor **Rust-nativ** werden.

## 📄 Lizenz

Noch keine Lizenz festgelegt.
