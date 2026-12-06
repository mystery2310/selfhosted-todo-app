# Rust: Core + Desktop (nativer Client)

Rust-Workspace für die Self-Hosted ToDo App – Spaltung des HTML-Prototyps (v0.9.7)
in eine geteilte Rust-Kernlogik und einen nativen Desktop-Client.

```
rust/
├── Cargo.toml          # Workspace
└── crates/
    ├── core/           # todo-core: Datenmodell + SQLite (rusqlite),
    │                   #   Wiederholungs-Logik, Datums-Helfer, Seed
    └── desktop/        # todo-desktop: native GUI mit egui/eframe
```

**Design-Entscheidung:** `todo-core` wird später auch vom Server-Crate
(Axum + Docker) geteilt – eine Datenmodell-Wahrheit, keine Logik-Duplikation.

## Bauen

```bash
cd rust
cargo build --release          # Debug: cargo build
cargo test -p todo-core        # Unit-Tests (Seed, Toggle, Wiederholungen)
```

## Unter Linux ausführen

```bash
./target/release/todo-desktop
```

Das ist eine einzelne, portable ELF-Binary (~20 MB) – kein Chromium, kein Node.
Voraussetzung ist nur eine laufende Desktop-Sitzung (X11 oder Wayland) +
GPU-Treiber. Unter Minimalsystemen (z. B. Debian-Container mit Desktop):

```bash
apt install libgl1 libx11-6 libxcursor1 libxrandr2 libxi6 libxkbcommon0 libwayland-client0
```

Unter Arch/Fedora ist auf Desktop-Systemen alles vorhanden.

Alternativ als Befehl installierbar:

```bash
cargo install --path crates/desktop   # landet in ~/.cargo/bin/todo-desktop
```

## Daten

SQLite unter `~/.local/share/todo-rust/tasks.sqlite`
(überschreibbar mit `TODO_DB=/pfad/zur/datei.sqlite ./todo-desktop`).
Beim ersten Start wird der Prototyp-Seed angelegt. Wiederkehrende Aufgaben
werden beim Start wie im HTML-Prototyp nachgezogen.

## Noch offen (nächste Schritte)

- `crates/server`: Axum-REST-API auf `todo-core` (dann Docker-Image, Multi-Stage)
- Desktop ↔ Server: GUI kann später wahlweise lokal (SQLite) oder per REST
  gegen einen Server arbeiten
- Subtasks/Kommentare in der Desktop-UI (im Core bereits im Datenmodell)
