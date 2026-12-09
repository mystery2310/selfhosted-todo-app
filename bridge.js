// bridge.js - Persistenz-Buecke Prototype <-> Rust-Backend (Tauri).
// Im normalen Browser (z. B. GitHub Pages) ist diese Datei ein No-op:
// localStorage wird unverändert weiter benutzt.
(function () {
  var core = window.__TAURI__ && window.__TAURI__.core;
  if (!core || typeof core.invoke !== "function") return; // Browser: nichts tun

  window.todoBackend = "sqlite";

  // Boot: Zustand aus SQLite laden, dann die App starten (async).
  window.todoBackendBoot = function (startApp) {
    core.invoke("load_state")
      .then(function (json) { startApp(json || null); })
      .catch(function (err) {
        console.error("load_state fehlgeschlagen:", err);
        startApp(null);
      });
  };

  // Jeder save()-Aufruf spiegelt den State zusaetzlich nach SQLite.
  window.todoBackendSave = function (json) {
    core.invoke("save_state", { json: json }).catch(function (err) {
      console.error("save_state fehlgeschlagen:", err);
    });
  };
})();
