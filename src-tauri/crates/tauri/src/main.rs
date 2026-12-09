#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::Mutex;
use tauri::State;

/// Geteilter SQLite-Zugriff (rusqlite::Connection ist nicht Sync).
struct Db(Mutex<todo_core::Store>);

fn db_path() -> String {
    let home = std::env::var("HOME").unwrap_or_else(|_| ".".to_string());
    format!("{home}/.local/share/todo-rust/tasks.sqlite")
}

#[tauri::command]
fn load_state(db: State<Db>) -> Result<Option<String>, String> {
    db.0.lock().map_err(|e| e.to_string())?
        .get_blob("app")
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn save_state(db: State<Db>, json: String) -> Result<(), String> {
    db.0.lock().map_err(|e| e.to_string())?
        .set_blob("app", &json)
        .map_err(|e| e.to_string())
}

fn main() {
    let path = db_path();
    if let Some(parent) = std::path::Path::new(&path).parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let store = todo_core::Store::open(&path).expect("SQLite konnte nicht geoeffnet werden");

    tauri::Builder::default()
        .manage(Db(Mutex::new(store)))
        .invoke_handler(tauri::generate_handler![load_state, save_state])
        .run(tauri::generate_context!())
        .expect("Fehler beim Start der Tauri-App");
}
