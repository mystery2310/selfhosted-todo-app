# 📋 Self-Hosted ToDo App

Eine selbstgehostete, datenschutzfreundliche ToDo-Listen-App – ohne Tracking, ohne Cloud-Abhängigkeit.

## 🚀 Status

**Phase 0 – Prototyp** · Das UI-Mockup v0.2 ist als klickbarer HTML-Prototyp verfügbar.

| Feature | Status |
|---|---|
| Tasks anlegen / bearbeiten / löschen | ✅ Prototyp |
| Listen / Kategorien | ✅ Prototyp |
| Priorität (Wichtig / Dringend) | ✅ Prototyp |
| Fälligkeitsdatum (inkl. Überfällig-Markierung) | ✅ Prototyp |
| Notiz pro Task | ✅ Prototyp |
| Suche & Filter (Offen / Erledigt / Alle) | ✅ Prototyp |
| Drag & Drop Sortierung | ✅ Prototyp |
| Dark Mode | ✅ Prototyp |
| localStorage-Persistenz | ✅ Prototyp |
| Single-User-Login | ⏳ Geplant (Backend-Chat) |
| Multi-User / Tags / Kalender | ⏳ Phase 2 |

## 🖥️ Prototyp ausprobieren

1. `todo-prototyp.html` herunterladen oder klonen
2. Im Browser öffnen – fertig. Kein Server nötig.

> Daten werden im Browser-localStorage gespeichert.

## 🗺️ Roadmap

```
Chat #0  ✅  Konzept, Datenmodell, API-Spec, Tech-Stack
Chat #1  ⏳  Backend/API (Node/Express, SQLite, Auth)
Chat #2  ⏳  Frontend/UI (React + Vite)
Chat #3  ⏳  Docker & Deployment
Chat #4  ⏳  Polish & Phase 2
```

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
