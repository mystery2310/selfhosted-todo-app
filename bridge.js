// bridge.js - Persistenz-Buecke Prototype <-> Rust-Backend (Tauri).
// Im normalen Browser (z. B. GitHub Pages) ist diese Datei ein No-op:
// localStorage wird unverändert weiter benutzt.
(function () {
  // Sichtbares Fehlerbanner: Wenn im Webview etwas schiefgeht (JS-Fehler,
  // hängende IPC-Aufrufe), sieht es direkt im App-Fenster aus. Bester
  // Debug-Weg, solange das Webview keine DevTools erlaubt.
  function showError(msg) {
    var b = document.getElementById("todo-error-banner");
    if (!b) {
      b = document.createElement("div");
      b.id = "todo-error-banner";
      b.style.cssText = "position:fixed;bottom:10px;left:50%;transform:translateX(-50%);z-index:99999;background:#dc2626;color:#fff;padding:8px 14px;border-radius:8px;font:13px system-ui;max-width:80vw;word-break:break-word;";
      (document.body || document.documentElement).appendChild(b);
    }
    b.textContent = "Fehler: " + msg;
    b.style.display = "block";
  }
  window.addEventListener("error", function (e) {
    showError(e.message + (e.filename ? " (" + e.filename + ":" + e.lineno + ")" : ""));
  });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e.reason;
    showError("Promise: " + ((r && (r.message || r.toString())) || "unbekannt"));
  });

  var core = window.__TAURI__ && window.__TAURI__.core;
  if (!core || typeof core.invoke !== "function") return; // Browser: nichts tun

  window.todoBackend = "sqlite";

  // Boot: Die App startet IMMER sofort (events.js). Sobald SQLite geantwortet
  // hat, wird der persistierte State nachgeladen und die UI neu gerendert.
  // Ein hängender oder fehlgeschlagener IPC blockiert die Bedienung nicht mehr.
  window.todoBackendLoad = function (applyPersisted) {
    var settled = false;
    var timer = setTimeout(function () {
      if (!settled) showError("load_state: IPC hängt seit 5s (Webview/IPC nicht bereit?)");
    }, 5000);
    core.invoke("load_state")
      .then(function (json) {
        settled = true; clearTimeout(timer);
        if (json) applyPersisted(json);
      })
      .catch(function (err) {
        settled = true; clearTimeout(timer);
        console.error("load_state fehlgeschlagen:", err);
        showError("load_state: " + ((err && (err.message || err)) || err));
      });
  };

  // Jeder save()-Aufruf spiegelt den State zusaetzlich nach SQLite.
  window.todoBackendSave = function (json) {
    core.invoke("save_state", { json: json }).catch(function (err) {
      console.error("save_state fehlgeschlagen:", err);
    });
  };
})();
