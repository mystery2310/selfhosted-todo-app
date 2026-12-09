use std::{fs, path::Path};

fn main() {
    let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
    let root = manifest.join("../../.."); // todo-app/ = Frontend-Quellen
    let dist = manifest.join("dist");
    fs::create_dir_all(&dist).unwrap();

    // Prototype-UI ist die einzige Quelle: todo-prototyp.html -> index.html
    let html = fs::read_to_string(root.join("todo-prototyp.html")).unwrap();
    fs::write(dist.join("index.html"), html).unwrap();
    for f in ["app.css", "app.js", "events.js", "bridge.js"] {
        fs::copy(root.join(f), dist.join(f)).unwrap();
        println!("cargo:rerun-if-changed=../../../{f}");
    }
    println!("cargo:rerun-if-changed=../../../todo-prototyp.html");
    println!("cargo:rerun-if-changed=build.rs");
    tauri_build::build()
}
