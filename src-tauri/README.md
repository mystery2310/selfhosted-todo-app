# src-tauri: Core + Tauri-Desktop-App

Rust-Workspace der Self-Hosted ToDo App – geteilte Kernlogik (`todo-core`) und native
Desktop-App auf Basis von **Tauri** (WebView + IPC-Brücke).

```
src-tauri/
├── Cargo.toml          # Workspace (Member: crates/core, crates/tauri)
└── crates/
    ├── core/           # todo-core: Datenmodell + SQLite (rusqlite),
    │                   #   Wiederholungs-Logik, Datums-Helfer, Seed
    └── tauri/          # todo-tauri: Tauri-App. build.rs kopiert
                        #   web/todo-prototyp.html + Assets → dist/;
                        #   main.rs stellt load_state/save_state (IPC) bereit
```

**Design-Entscheidung:** `todo-core` wird später auch vom Server-Crate
(Axum + Docker) geteilt – eine Datenmodell-Wahrheit, keine Logik-Duplikation.

> **Historie:** Der frühere egui-Desktop-Crate (`crates/desktop`) wurde mit v0.9.7 entfernt –
> die Desktop-Präsenz läuft jetzt über die Tauri-App (dieselbe Web-UI im WebView).

## Bauen

```bash
cd src-tauri
cargo build --release          # Debug: cargo build
cargo test -p todo-core        # Unit-Tests (Seed, Toggle, Wiederholungen)
```

## Unter Linux ausführen

```bash
./target/release/todo-tauri
```

Voraussetzung: laufende Desktop-Sitzung (X11 oder Wayland) + WebKitGTK:

```bash
apt install libwebkit2gtk-4.1-0 libgtk-3-0 libayatana-appindicator3-1
```

Bundling als AppImage/Deb (optional):

```bash
cargo install tauri-cli
cargo tauri build              # Targets s. crates/tauri/tauri.conf.json
```

## Daten

SQLite unter `~/.local/share/todo-rust/tasks.sqlite`.
Der App-Zustand wird als JSON-Blob (`app`) in der DB gespeichert;
`Store::open` migriert das Schema und zieht überfällige Wiederholungen nach
(`advance_recurring()`), wie im HTML-Prototyp.

## Noch offen (nächste Schritte)

- `crates/server`: Axum-REST-API auf `todo-core` (dann Docker-Image, Multi-Stage)
- Desktop ↔ Server: App kann später wahlweise lokal (SQLite) oder per REST arbeiten
- Tauri-Feinschliff: Menü, Updater, Signierung; Mobile-Prototyp integrieren