use std::{fs, path::Path};

fn main() {
    let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
    let root = manifest.join("../../.."); // Repo-Root; Frontend-Quellen liegen in web/
    let dist = manifest.join("dist");
    fs::create_dir_all(&dist).unwrap();

    // Prototype-UI ist die einzige Quelle: web/todo-prototyp.html -> index.html
    let html = fs::read_to_string(root.join("web/todo-prototyp.html")).unwrap();
    fs::write(dist.join("index.html"), html).unwrap();
    for f in ["app.css", "app.js", "events.js", "bridge.js", "shared.js"] {
        fs::copy(root.join("web").join(f), dist.join(f)).unwrap();
        println!("cargo:rerun-if-changed=../../../web/{f}");
    }
    println!("cargo:rerun-if-changed=../../../web/todo-prototyp.html");
    println!("cargo:rerun-if-changed=build.rs");
    tauri_build::build()
}
