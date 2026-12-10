/* ============================================================
   ToDo Mobile – Prototyp (Phase 2–5)
   Material Design 3 · Eigene Mobile-Logik – Desktop bleibt unberührt.
   Daten: localStorage-Key "todo-mobile-v1" (getrennt vom Desktop).
   ============================================================ */
"use strict";

window.APP_VERSION = "v0.9.8";
const STORAGE_KEY = "todo-mobile-v1";

/* ---------- helpers ---------- */
/* uid/fmtLocal/addDays/todayStr/parseISO + Repeat-Logik: siehe shared.js */
const $ = (sel) => document.querySelector(sel);
const dayDiff = (a, b) => Math.round((parseISO(a) - parseISO(b)) / 86400000);
const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dueShort = (iso) => { const d = parseISO(iso); return d.toLocaleDateString("de-DE", { day: "numeric", month: "short" }); };
const prioMeta = (p) => ({ 2: { t: "Dringend", c: "p2" }, 1: { t: "Wichtig", c: "p1" } }[p] || null);
// Wiederholung wie Desktop – Label + Nächstes-Datum kommen aus shared.js
// (Single Source of Truth). repeatT bleibt als kurze Alias für die Mobile-UI.
// Strings ("daily"…), Alt-Form { n } und Objekte werden abwärtskompatibel
// via normalizeRepeat behandelt.
const repeatT = (r) => repeatLabel(r);

/* ---------- Demo-Daten (Phase 5: angereichert) ---------- */
// Farbraum für neu angelegte Projekte (Rotation; die ersten drei = Seed-Farben)
const PROJ_COLORS = ["#7c3aed", "#2563eb", "#16a34a", "#d97706", "#dc2626", "#db2777", "#0891b2"];
function seedState() {
  const t = todayStr(), tm = fmtLocal(addDays(new Date(), 1)), yd = fmtLocal(addDays(new Date(), -1)),
        d5 = fmtLocal(addDays(new Date(), 5)), d12 = fmtLocal(addDays(new Date(), 12));
  const lists = [
    { id: "l1", name: "Privat", color: "#7c3aed", icon: "🏠" },
    { id: "l2", name: "Arbeit", color: "#2563eb", icon: "💼" },
    { id: "l3", name: "Urlaub", color: "#16a34a", icon: "🏖️" },
  ];
  const labels = [
    { id: "lb1", name: "Zuhause", color: "#16a34a" },
    { id: "lb2", name: "Wichtig", color: "#dc2626" },
    { id: "lb3", name: "Einkauf", color: "#d97706" },
  ];
  const tasks = [
    { id: uid(), title: "Mobile-Prototyp ausprobieren 👋", desc: "Alles läuft lokal im Browser (localStorage). Tipp: Aufgaben nach links/rechts wischen!", listId: null, due: t, priority: 2, done: false, labels: ["lb1"], order: 0, comments: [{ id: uid(), text: "Viel Spaß beim Testen 🎉", ts: Date.now() - 3600e3 }] },
    { id: uid(), title: "Wochenreport schreiben", desc: "Kurze Zusammenfassung der Fortschritte.", listId: "l2", due: t, priority: 1, done: false, labels: ["lb2"], order: 1, subtasks: [{ id: uid(), title: "Zahlen zusammenstellen", done: true }, { id: uid(), title: "Text formulieren", done: false }] },
    { id: uid(), title: "Blumen gießen", desc: "", listId: "l1", due: t, priority: 0, done: false, labels: [], order: 2, repeat: "weekly" },
    { id: uid(), title: "Einkaufsliste machen", desc: "", listId: "l1", due: tm, priority: 1, done: false, labels: ["lb1", "lb3"], order: 3, subtasks: [{ id: uid(), title: "Gemüse", done: false }, { id: uid(), title: "Kaffee", done: false }] },
    { id: uid(), title: "Steuerunterlagen sortieren", desc: "", listId: "l1", due: yd, priority: 1, done: false, labels: [], order: 4 },
    { id: uid(), title: "Flug buchen", desc: "", listId: "l3", due: d5, priority: 1, done: false, labels: [], order: 5 },
    { id: uid(), title: "Hotel reservieren", desc: "", listId: "l3", due: d5, priority: 0, done: false, labels: [], order: 6 },
    { id: uid(), title: "Geschenk für Mama", desc: "", listId: "l3", due: d12, priority: 2, done: false, labels: [], order: 7 },
    { id: uid(), title: "Git-Repo für die App anlegen", desc: "", listId: "l2", due: null, priority: 0, done: true, labels: [], order: 8 },
  ];
  return { lists, tasks, labels, view: "today", filter: "open", sort: "manual", prioFilter: "all", labelFilter: "all" };
}

let state;
try { state = JSON.parse(localStorage.getItem(STORAGE_KEY)) || seedState(); }
catch { state = seedState(); }
state.filter = state.filter || "open";
state.sort = state.sort || "manual";
state.prioFilter = state.prioFilter || "all";
state.labelFilter = state.labelFilter || "all";
// Gespeicherte Filter (v0.9.8): [{id, name, view, chip, prio, sort, search}]
state.filters = Array.isArray(state.filters) ? state.filters : [];
state.schema = state.schema || 1; // Schema-Version für künftige Migrationen (analog app.js)
// Erinnerungen (v0.9.8): standardmäßig an; Aus über das Einstellungs-Sheet.
state.remindersEnabled = state.remindersEnabled !== false;
// Theme (v0.9.8): Default "auto" (folgt dem System); Alt-Werte bleiben erhalten.
state.theme = ["light", "dark", "auto"].includes(state.theme) ? state.theme : "auto";
// Migration v0.9.8: Der alte "Mehr"-Tab entfällt – alter Zustand → Projekte.
if (state.view === "more") state.view = "projects";
const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
// Überfällige Wiederholer beim Laden nachziehen (Semantik wie Desktop – shared.js).
advanceRecurringTasks(state, save);

/* ---------- Session-Zustand (nicht persistiert) ---------- */
let query = "";
let selection = new Set();     // IDs im Bulk-Auswahlmodus
let selectMode = false;
// Aktuell angewandter gespeicherter Filter (v0.9.8): reine UI-Markierung,
// wird nie persistiert (Suchtext überlebt einen Reload nicht) und gehoben,
// sobald die Auswahl manuell geändert wird.
let activeFilterId = null;

/* ---------- Ripple (MD3) ---------- */
document.addEventListener("pointerdown", (e) => {
  const host = e.target.closest(".ripple-host, button, .nav-item, .task-card, .proj-row, .chip");
  if (!host || host.closest(".sheet-overlay")) return;
  host.classList.add("ripple-host");
  const r = host.getBoundingClientRect();
  const size = Math.max(r.width, r.height) * 1.1;
  const span = document.createElement("span");
  span.className = "ripple";
  span.style.width = span.style.height = size + "px";
  span.style.left = (e.clientX - r.left - size / 2) + "px";
  span.style.top = (e.clientY - r.top - size / 2) + "px";
  host.appendChild(span);
  setTimeout(() => span.remove(), 500);
});

/* ---------- Snackbar (MD3) mit optionaler Aktion (Undo) ---------- */
let snackTimer = null;
function showSnackbar(text, actionLabel, actionFn) {
  const s = $("#snackbar");
  s.innerHTML = `<span>${escapeHtml(text)}</span>` +
    (actionLabel ? `<button class="snack-action">${escapeHtml(actionLabel)}</button>` : "");
  if (actionLabel) s.querySelector(".snack-action").addEventListener("click", () => { hideSnack(); actionFn(); });
  s.classList.add("show");
  clearTimeout(snackTimer);
  snackTimer = setTimeout(hideSnack, actionLabel ? 4200 : 2600);
}
function hideSnack() { $("#snackbar").classList.remove("show"); }

/* ---------- App-Dialog (MD3) – ersetzt native confirm()/prompt() ---------- */
function appDialog(opts = {}) {
  return new Promise(resolve => {
    const ov = document.createElement("div");
    ov.className = "app-dialog-overlay";
    ov.innerHTML = `
      <div class="app-dialog" role="dialog" aria-modal="true">
        <div class="app-dialog-title">${escapeHtml(opts.title || "")}</div>
        ${opts.text ? `<div class="app-dialog-text">${escapeHtml(opts.text)}</div>` : ""}
        ${opts.input ? `<input class="app-dialog-input" type="${opts.input.type || "text"}" value="${escapeHtml(opts.input.value ?? "")}">` : ""}
        <div class="app-dialog-actions">
          <button type="button" class="dialog-btn" data-dlg="cancel">${escapeHtml(opts.cancelLabel || "Abbrechen")}</button>
          <button type="button" class="dialog-btn${opts.danger ? " danger" : ""}" data-dlg="ok">${escapeHtml(opts.confirmLabel || "OK")}</button>
        </div>
      </div>`;
    document.body.appendChild(ov);
    requestAnimationFrame(() => ov.classList.add("open"));
    const inp = ov.querySelector(".app-dialog-input");
    const close = v => {
      document.removeEventListener("keydown", onKey);
      ov.classList.remove("open");
      setTimeout(() => ov.remove(), 200);
      resolve(v);
    };
    const onKey = e => { if (e.key === "Escape") close(null); };
    document.addEventListener("keydown", onKey);
    ov.querySelector('[data-dlg="cancel"]').addEventListener("click", () => close(null));
    ov.querySelector('[data-dlg="ok"]').addEventListener("click", () => close(inp ? inp.value : true));
    ov.addEventListener("click", e => { if (e.target === ov) close(null); });
    if (inp) { inp.focus(); inp.select?.(); inp.addEventListener("keydown", e => { if (e.key === "Enter") close(inp.value); }); }
  });
}

/* ---------- Theme (v0.9.8: Hell/Dunkel/Automatisch) ---------- */
// Modi: "light" | "dark" | "auto" (Default). "auto" folgt der System-Einstellung
// (matchMedia) und wechselt live, wenn das System umschaltet.
// Anders als Desktop wird der Modus hier im State gespeichert (state.theme).
const THEME_MODES = ["light", "dark", "auto"];
const THEME_TITLES = { light: "Theme: Hell", dark: "Theme: Dunkel", auto: "Theme: Automatisch" };
function themeMode() { return THEME_MODES.includes(state.theme) ? state.theme : "auto"; }
function systemDark() { return matchMedia("(prefers-color-scheme: dark)").matches; }
function applyTheme() {
  const mode = themeMode();
  const effective = mode === "auto" ? (systemDark() ? "dark" : "light") : mode;
  document.body.dataset.theme = effective;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = (effective === "dark") ? "#141218" : "#f3edf7";
  $("#themeBtn").title = THEME_TITLES[mode];
  // Auswahl im Einstellungs-Sheet synchron halten (falls offen)
  document.querySelectorAll("#setTheme [data-theme-set]").forEach(b =>
    b.classList.toggle("active", b.dataset.themeSet === mode));
}
// App-Bar-Button: durchläuft schnell die drei Modi (Details im Einstellungs-Sheet)
$("#themeBtn").addEventListener("click", () => {
  state.theme = THEME_MODES[(THEME_MODES.indexOf(themeMode()) + 1) % 3];
  save(); applyTheme();
});
// Modus "auto": live auf System-Wechsel reagieren
try {
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (themeMode() === "auto") applyTheme();
  });
} catch (e) { /* ältere Browser ohne addEventListener auf MQL */ }

/* ---------- Suche ---------- */
$("#searchToggleBtn").addEventListener("click", () => {
  const w = $("#searchWrap");
  w.hidden = !w.hidden;
  if (!w.hidden) $("#mobileSearch").focus();
  else { $("#mobileSearch").value = ""; query = ""; render(); }
});
$("#mobileSearch").addEventListener("input", (e) => { query = e.target.value.toLowerCase(); activeFilterId = null; render(); });

/* ============================================================
   Bottom Sheet (MD3) – generisches System mit Stack
   ============================================================ */
function openSheet(html, opts = {}) {
  const ov = $("#sheetOverlay"), sh = $("#sheet");
  sh.className = "sheet" + (opts.className ? " " + opts.className : "");
  sh.innerHTML = html;
  ov.hidden = false;
  requestAnimationFrame(() => { ov.classList.add("open"); sh.scrollTop = 0; });
  document.body.style.overflow = "hidden";
}
function closeSheet() {
  const ov = $("#sheetOverlay");
  ov.classList.remove("open");
  setTimeout(() => { ov.hidden = true; $("#sheet").innerHTML = ""; }, 260);
  document.body.style.overflow = "";
}
$("#sheetOverlay").addEventListener("click", (e) => { if (e.target === e.currentTarget) closeSheet(); });

/* ---------- Tasks-Utilities ---------- */
function findTask(id) { return state.tasks.find(t => t.id === id); }
function listById(id) { return state.lists.find(l => l.id === id); }
function labelById(id) { return state.labels.find(l => l.id === id); }

function filteredTasks() {
  let ts = state.tasks.filter(t =>
    state.filter === "done" ? t.done : state.filter === "all" ? true : !t.done);
  if (query) ts = ts.filter(t => (t.title + " " + (t.desc || "")).toLowerCase().includes(query));
  if (state.prioFilter !== "all") ts = ts.filter(t => t.priority === Number(state.prioFilter));
  if (state.labelFilter !== "all") ts = ts.filter(t => (t.labels || []).includes(state.labelFilter));
  const arr = [...ts];
  if (state.sort === "due") arr.sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  else if (state.sort === "priority") arr.sort((a, b) => b.priority - a.priority);
  else if (state.sort === "created") arr.sort((a, b) => (b.created || 0) - (a.created || 0));
  else arr.sort((a, b) => a.order - b.order);
  return arr;
}

// nextDueDate: kommt aus shared.js – normalisiert String-Repeat ("daily"…) und
// Alt-Form { n }, behandelt Wochentage + Monats-Overflow (31.1. + 1 Monat → letzter Feb-Tag).

// Abhaken wie Desktop: normale Aufgabe => done; wiederholende => neue Instanz + Undo.
function toggleDone(id) {
  const t = findTask(id); if (!t) return;
  if (t.done) { t.done = false; save(); render(); return; }
  if (t.repeat) {
    const copy = JSON.parse(JSON.stringify(t));
    copy.id = uid();
    copy.due = nextDueDate(t.due, t.repeat) || t.due;
    copy.done = false;
    copy.order = (t.order ?? 0) - 0.5; // direkt vor die alte Aufgabe
    copy.subtasks = [];
    copy.comments = [];
    t.done = true;
    state.tasks.push(copy);
    save(); render();
    showSnackbar("🔁 Wiederholung: nächste Instanz erzeugt ✓", "Rückgängig", () => {
      state.tasks = state.tasks.filter(x => x.id !== copy.id);
      t.done = false;
      save(); render();
    });
    return;
  }
  t.done = true;
  save(); render();
}

function deleteTask(id) {
  const t = findTask(id); if (!t) return;
  const idx = state.tasks.indexOf(t);
  state.tasks.splice(idx, 1);
  save(); render();
  showSnackbar(`„${t.title.slice(0, 24)}${t.title.length > 24 ? "…" : ""}" gelöscht`, "Rückgängig", () => {
    state.tasks.splice(Math.min(idx, state.tasks.length), 0, t);
    save(); render();
  });
}

/* ---------- Task-Karte mit Swipe ---------- */
function taskCardHTML(task) {
  const list = listById(task.listId);
  const overdue = task.due && !task.done && task.due < todayStr();
  const dueToday = task.due === todayStr() && !task.done;
  const dueBits = [];
  if (task.due) dueBits.push((overdue ? "⚠ " : "") + (dueToday ? "Heute" : dueShort(task.due)));
  if (task.repeat) dueBits.push("🔁");
  const pm = prioMeta(task.priority);
  const subs = (task.subtasks || []).length;
  const doneSubs = (task.subtasks || []).filter(s => s.done).length;
  const chips = [
    pm ? `<span class="pill ${pm.c}">${pm.t}</span>` : "",
    ...(task.labels || []).map(id => { const l = labelById(id); return l ? `<span class="pill label" style="--c:${l.color}">${escapeHtml(l.name)}</span>` : ""; }),
    (subs ? `<span class="pill">☑ ${doneSubs}/${subs}</span>` : ""),
    (task.comments && task.comments.length ? `<span class="pill">💬 ${task.comments.length}</span>` : ""),
  ].join("");
  const metaBits = [
    list ? `${list.icon || ""} ${list.name}` : "",
    ...dueBits,
  ].filter(Boolean).join(" · ");
  return `
  <div class="swipe-wrap" data-card="${task.id}">
    <div class="swipe-bg swipe-bg-left"><svg viewBox="0 0 24 24"><path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg></div>
    <div class="swipe-bg swipe-bg-right"><svg viewBox="0 0 24 24"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg></div>
    <div class="task-card ${task.done ? "done" : ""} ${selection.has(task.id) ? "selected" : ""}" data-task="${task.id}" data-swipe>
      <button class="md-check ${task.done ? "on" : ""}" data-toggle="${task.id}" aria-label="Erledigt"></button>
      <div class="task-body">
        <div class="task-title">${escapeHtml(task.title)}</div>
        ${metaBits || chips ? `<div class="task-meta-row">${overdue ? `<span class="task-meta overdue">${escapeHtml(metaBits)}</span>` : metaBits ? `<span class="task-meta">${escapeHtml(metaBits)}</span>` : ""} ${chips}</div>` : ""}
      </div>
    </div>
  </div>`;
}

function bindCards(container) {
  container.querySelectorAll("[data-toggle]").forEach(btn =>
    btn.addEventListener("click", (e) => { e.stopPropagation(); toggleDone(btn.dataset.toggle); }));
  container.querySelectorAll("[data-task]").forEach(card => {
    card.addEventListener("click", (e) => {
      if (e.target.closest(".md-check")) return;
      const id = card.dataset.task;
      if (selectMode) { toggleSelect(id); return; }
      openTaskSheet(id);
    });
    attachSwipe(card);
  });
}

/* ---------- Wischgesten (Phase 2) ---------- */
function attachSwipe(card) {
  const wrap = card.parentElement;
  let startX = 0, curX = 0, dragging = false, decided = null, startY = 0;
  card.addEventListener("touchstart", (e) => {
    startX = e.touches[0].clientX; startY = e.touches[0].clientY;
    curX = startX; dragging = true; decided = null;
    card.style.transition = "none";
  }, { passive: true });
  card.addEventListener("touchmove", (e) => {
    if (!dragging) return;
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;
    if (decided === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      decided = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    }
    if (decided !== "x") return;
    curX = startX + dx;
    const clamped = Math.max(-96, Math.min(96, dx));
    card.style.transform = `translateX(${clamped}px)`;
    wrap.classList.toggle("swipe-left-open", clamped < -40);
    wrap.classList.toggle("swipe-right-open", clamped > 40);
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  card.addEventListener("touchend", () => {
    if (!dragging) return;
    dragging = false;
    const dx = curX - startX;
    card.style.transition = "transform .2s ease";
    card.style.transform = "";
    wrap.classList.remove("swipe-left-open", "swipe-right-open");
    if (dx > 64) { toggleDone(card.dataset.task); }
    else if (dx < -64) { deleteTask(card.dataset.task); }
  });
}

/* ============================================================
   Views
   ============================================================ */
const TITLES = { today: "Heute", upcoming: "Geplant", projects: "Projekte" };

function filterChipsHTML() {
  return `
    <div class="filter-bar">
      <button class="chip ${state.filter === "open" ? "active" : ""}" data-filter="open">Offen</button>
      <button class="chip ${state.filter === "done" ? "active" : ""}" data-filter="done">Erledigt</button>
      <button class="chip ${state.filter === "all" ? "active" : ""}" data-filter="all">Alle</button>
      <select class="mini-select" id="prioFilter" title="Priorität">
        <option value="all" ${state.prioFilter === "all" ? "selected" : ""}>Alle Prio</option>
        <option value="2" ${state.prioFilter === "2" ? "selected" : ""}>🔴 Dringend</option>
        <option value="1" ${state.prioFilter === "1" ? "selected" : ""}>🟡 Wichtig</option>
        <option value="0" ${state.prioFilter === "0" ? "selected" : ""}>Ohne Prio</option>
      </select>
      <select class="mini-select" id="sortSelect" title="Sortierung">
        <option value="manual" ${state.sort === "manual" ? "selected" : ""}>Manuell</option>
        <option value="due" ${state.sort === "due" ? "selected" : ""}>Fälligkeit</option>
        <option value="priority" ${state.sort === "priority" ? "selected" : ""}>Priorität</option>
      </select>
      <button class="chip ${selectMode ? "active" : ""}" id="selModeBtn">☑ Auswahl</button>
    </div>`;
}

function bindFilterBar(c) {
  // Manuelle Änderung hebt die Markierung eines angewandten gespeicherten
  // Filters auf – die Auswahl passt dann nicht mehr dazu.
  c.querySelectorAll("[data-filter]").forEach(b => b.addEventListener("click", () => {
    state.filter = b.dataset.filter; activeFilterId = null; save(); render();
  }));
  const pf = c.querySelector("#prioFilter");
  if (pf) pf.addEventListener("change", () => { state.prioFilter = pf.value; activeFilterId = null; save(); render(); });
  const ss = c.querySelector("#sortSelect");
  if (ss) ss.addEventListener("change", () => { state.sort = ss.value; activeFilterId = null; save(); render(); });
  c.querySelector("#selModeBtn")?.addEventListener("click", () => { selectMode = !selectMode; selection.clear(); updateSelectBar(); render(); });
}

function emptyState(icon, text) {
  return `<div class="empty-state"><div class="big">${icon}</div>${text}</div>`;
}

function renderToday() {
  const t = todayStr();
  const all = filteredTasks();
  // Filter "Erledigt": nur erledigte Tasks, ohne die offenen Abschnitte
  if (state.filter === "done") {
    const done = all.filter(x => x.done);
    return done.length
      ? `<div class="section-header">Erledigt</div>${done.map(taskCardHTML).join("")}`
      : emptyState("✅", "Nichts erledigt.");
  }
  const overdue = all.filter(x => x.due && x.due < t && !x.done);
  const today = all.filter(x => x.due === t && !x.done);
  const nodate = all.filter(x => !x.due && !x.done && x.listId === null);
  const done = all.filter(x => x.done);
  const showDone = state.filter !== "open";
  return `
    <div class="section-header">Überfällig</div>
    ${overdue.length ? overdue.map(taskCardHTML).join("") : emptyState("🎉", "Nichts überfällig.")}
    <div class="section-header">Heute</div>
    ${today.length ? today.map(taskCardHTML).join("") : emptyState("🛋️", "Nichts für heute open.")}
    ${nodate.length ? `<div class="section-header">Ohne Datum</div>${nodate.map(taskCardHTML).join("")}` : ""}
    ${showDone && done.length ? `<div class="section-header">Erledigt</div>${done.map(taskCardHTML).join("")}` : ""}
  `;
}

function renderUpcoming() {
  const all = filteredTasks();
  const upcoming = all.filter(x => x.due && x.due > todayStr() && (!x.done || state.filter !== "open"))
    .sort((a, b) => a.due.localeCompare(b.due));
  if (!upcoming.length) return emptyState("🗓️", "Nichts geplant.");
  const groups = new Map();
  upcoming.forEach(t => { if (!groups.has(t.due)) groups.set(t.due, []); groups.get(t.due).push(t); });
  let html = "";
  for (const [due, ts] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const diff = dayDiff(due, todayStr());
    const name = diff === 1 ? "Morgen" : parseISO(due).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
    html += `<div class="section-header">${name}</div>${ts.map(taskCardHTML).join("")}`;
  }
  return html;
}

function renderProjects() {
  // Gespeicherte Filter (v0.9.8): Abschnitt ganz oben; Klick wendet an,
  // ✕ löscht (Snackbar mit Rückgängig). Der aktive Filter ist hervorgehoben.
  let html = `<div class="section-header">Gespeicherte Filter</div>`;
  const filters = state.filters || [];
  if (!filters.length) {
    html += `<p class="filters-hint">Noch keine gemerkten Filter. Über die Filterleiste (Offen/Erledigt, Prio, Suche) einstellen und dann hier „💾 Merken“ tippen.</p>`;
  } else {
    filters.forEach(f => {
      html += `
      <div class="proj-row${activeFilterId === f.id ? " active-filter" : ""}" data-fapply="${f.id}">
        <span class="proj-avatar" style="background:var(--md-primary-container);color:var(--md-on-primary-container)">🔖</span>
        <div style="flex:1;min-width:0">
          <div class="proj-name">${escapeHtml(f.name)}</div>
          <div class="task-meta">${escapeHtml(mobileFilterDesc(f))}</div>
        </div>
        <button class="filter-del-btn" data-fdel="${f.id}" title="Filter löschen">✕</button>
      </div>`;
    });
  }
  html += `
    <button class="proj-row add-row ripple-host" id="saveFilterBtnMob">
      <span class="proj-avatar" style="background:var(--md-primary-container);color:var(--md-on-primary-container)">💾</span>
      <div style="flex:1"><div class="proj-name">Aktuellen Filter merken</div><div class="task-meta">Ansicht · Status · Prio · Suche · Sortierung</div></div>
    </button>`;
  html += state.lists.map(l => {
    const open = state.tasks.filter(t => t.listId === l.id && !t.done).length;
    return `
      <div class="proj-row" data-proj="${l.id}">
        <span class="proj-avatar" style="background:${l.color}22;color:${l.color}">${escapeHtml(l.icon || l.name[0])}</span>
        <div style="flex:1;min-width:0">
          <div class="proj-name">${escapeHtml(l.name)}</div>
          <div class="task-meta">${open} offen</div>
        </div>
        <svg class="chev" viewBox="0 0 24 24"><path d="M8.6 16.6 13.2 12 8.6 7.4 10 6l6 6-6 6z"/></svg>
      </div>`;
  }).join("");
  html += `
    <button class="proj-row add-row ripple-host" id="newProjBtn">
      <span class="proj-avatar" style="background:var(--md-primary-container);color:var(--md-on-primary-container)">＋</span>
      <div style="flex:1"><div class="proj-name">Neues Projekt</div></div>
    </button>`;
  return html;
}

function renderProjectDetail(listId) {
  const l = listById(listId);
  const ts = filteredTasks().filter(t => t.listId === listId);
  return `
    ${ts.length ? ts.map(taskCardHTML).join("") : emptyState("📭", "Noch keine Aufgaben in „" + escapeHtml(l.name) + "“.")}
    <button class="chip add-task-row" data-addtolist="${listId}">＋ Aufgabe in ${escapeHtml(l.name)}</button>`;
}

/* ---------- Gespeicherte Filter (v0.9.8) ----------
   Momentaufnahme der Filterauswahl: { id, name, view, chip, prio, sort, search }.
   Anwenden validiert jede Komponente; gelöschte Projekte fallen auf "today"
   zurück (Hinweis per Snackbar). Manuelles Ändern hebt die Markierung auf. */
const MOB_VIEW_NAMES = { today: "Heute", upcoming: "Geplant", projects: "Projekte" };
const MOB_CHIP_NAMES = { open: "Offen", done: "Erledigt", all: "Alle" };
const MOB_SORT_NAMES = { manual: "Manuell", due: "Fälligkeit", priority: "Priorität" };

function mobileFilterDesc(f) {
  const viewName = MOB_VIEW_NAMES[f.view] || (listById(String(f.view).replace(/^project:/, ""))?.name ?? "Heute");
  const parts = [viewName, MOB_CHIP_NAMES[f.chip] || "Offen"];
  if (f.prio === "2") parts.push("🔴 Dringend");
  else if (f.prio === "1") parts.push("🟡 Wichtig");
  else if (f.prio === "0") parts.push("Ohne Prio");
  parts.push(MOB_SORT_NAMES[f.sort] || "Manuell");
  if (f.search) parts.push(`„${f.search}“`);
  return parts.join(" · ");
}

function mobileFilterSnapshot() {
  return { view: state.view, chip: state.filter, prio: state.prioFilter, sort: state.sort, search: query };
}

function addMobileFilter(name) {
  const trimmed = String(name ?? "").trim();
  if (!trimmed) return null;
  const f = Object.assign({ id: uid(), name: trimmed }, mobileFilterSnapshot());
  state.filters.push(f);
  activeFilterId = f.id; // die aktuelle Auswahl stammt genau aus diesem Filter
  save(); render();
  return f;
}

function applyMobileFilter(f) {
  if (!f) return;
  let note = null;
  // Ansicht: unbekanntes/gelöschtes Projekt → "today" (Mobile-Standardansicht)
  let view = f.view;
  if (String(view).startsWith("project:")) {
    if (!state.lists.some(l => l.id === view.slice(8))) { view = "today"; note = "Gespeichertes Projekt gibt es nicht mehr – zeige „Heute“."; }
  } else if (!["today", "upcoming", "projects"].includes(view)) {
    view = "today"; note = "Gespeicherte Ansicht gibt es nicht mehr – zeige „Heute“.";
  }
  state.view = view;
  state.filter = ["open", "done", "all"].includes(f.chip) ? f.chip : "open";
  state.prioFilter = ["all", "0", "1", "2"].includes(String(f.prio)) ? String(f.prio) : "all";
  state.sort = ["manual", "due", "priority"].includes(f.sort) ? f.sort : "manual";
  // Suchtext wiederherstellen (Suchleiste aufklappen, wenn ein Text gemerkt wurde)
  query = typeof f.search === "string" ? f.search : "";
  const inp = $("#mobileSearch");
  if (inp) inp.value = query;
  $("#searchWrap").hidden = !query;
  activeFilterId = f.id;
  save(); render();
  if (note) showSnackbar(note);
}

function deleteMobileFilter(id) {
  const idx = state.filters.findIndex(f => f.id === id);
  if (idx < 0) return;
  const [f] = state.filters.splice(idx, 1);
  if (activeFilterId === id) activeFilterId = null;
  save(); render();
  showSnackbar(`Filter „${f.name}“ gelöscht`, "Rückgängig", () => {
    state.filters.splice(idx, 0, f);
    save(); render();
  });
}

async function openMobileFilterSave() {
  const name = await appDialog({
    title: "💾 Filter merken",
    text: "Name für die aktuelle Auswahl (Ansicht, Status, Prio, Suche, Sortierung):",
    input: { type: "text", value: "" },
    confirmLabel: "Merken",
  });
  if (name == null) return;
  const f = addMobileFilter(name);
  if (!f) { showSnackbar("Bitte einen Namen eingeben"); return; }
  showSnackbar(`Filter „${f.name}“ gemerkt`);
}

/* ============================================================
   Einstellungen (v0.9.8): Bottom Sheet
   Ersetzt den alten „Mehr"-Tab: Theme, Erinnerungen, Daten, Info.
   ============================================================ */
function updateMobileNotifStatus(sh) {
  const status = sh.querySelector("#setNotifStatus");
  const btn = sh.querySelector("#setNotifBtn");
  if (!notifAvailable()) {
    status.textContent = "Dieser Browser unterstützt keine Benachrichtigungen – Erinnerung erscheint als Snackbar in der App.";
    btn.hidden = true;
  } else if (notifPermission() === "granted") {
    status.textContent = "✅ Browser-Benachrichtigungen erlaubt.";
    btn.hidden = true;
  } else if (notifPermission() === "denied") {
    status.textContent = "⚠️ Benachrichtigungen wurden blockiert (Browser-Einstellungen prüfen). Fallback: Snackbar in der App.";
    btn.hidden = true;
  } else {
    status.textContent = "Noch nicht erlaubt.";
    btn.hidden = false;
  }
}

function openSettingsSheet() {
  const openCount = state.tasks.filter(t => !t.done).length;
  const html = `
    <div class="sheet-handle"></div>
    <div class="sheet-head">
      <div class="sheet-title">⚙️ Einstellungen</div>
      <button class="icon-btn" data-close title="Schließen"><svg viewBox="0 0 24 24"><path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/></svg></button>
    </div>
    <div class="sheet-body">
      <div class="settings-group-label">Erscheinungsbild</div>
      <div class="settings-seg" id="setTheme">
        <button class="chip" data-theme-set="light">☀ Hell</button>
        <button class="chip" data-theme-set="dark">🌙 Dunkel</button>
        <button class="chip" data-theme-set="auto">🖥 Automatisch</button>
      </div>

      <div class="settings-group-label">Erinnerungen</div>
      <div class="settings-row">
        <label class="settings-switch">
          <input type="checkbox" id="setRemindToggle"${state.remindersEnabled !== false ? " checked" : ""}>
          <span>Erinnerungen eingeschaltet</span>
        </label>
      </div>
      <div class="settings-note" id="setNotifStatus"></div>
      <button class="chip" id="setNotifBtn" hidden>Erlauben</button>
      <p class="settings-hint">Erinnerungen erscheinen nur, solange die App geöffnet ist – kein Push-Dienst, kein Backend. Ohne Browser-Erlaubnis kommen sie als Snackbar in der App an.</p>

      <div class="settings-group-label">Daten</div>
      <div class="proj-row" id="setExport"><span class="proj-avatar">⬇️</span><div style="flex:1"><div class="proj-name">Daten exportieren (JSON)</div><div class="task-meta">Alles in einer Datei</div></div></div>
      <div class="proj-row" id="setImport"><span class="proj-avatar">⬆️</span><div style="flex:1"><div class="proj-name">Daten importieren (JSON)</div><div class="task-meta">Ersetzt den aktuellen Bestand</div></div></div>
      <div class="proj-row" id="setReset"><span class="proj-avatar">♻️</span><div style="flex:1"><div class="proj-name">Demo-Daten zurücksetzen</div><div class="task-meta">${openCount} offene Aufgaben</div></div></div>
      <input type="file" id="setImportFile" accept="application/json,.json" hidden>
      <p class="settings-hint">Der Export enthält alle Aufgaben, Projekte und Labels als JSON-Datei. Der Import ersetzt den gesamten aktuellen Bestand.</p>

      <div class="settings-foot">Prototyp ${window.APP_VERSION} · Material Design 3<br>Daten: localStorage („${STORAGE_KEY}“)</div>
    </div>`;
  openSheet(html);
  const sh = $("#sheet");
  sh.querySelector("[data-close]").addEventListener("click", closeSheet);

  // Theme: drei Modi direkt wählbar (App-Bar-Button nutzt applyTheme)
  sh.querySelectorAll("#setTheme [data-theme-set]").forEach(b => {
    b.classList.toggle("active", b.dataset.themeSet === themeMode());
    b.addEventListener("click", () => { state.theme = b.dataset.themeSet; save(); applyTheme(); });
  });

  // Erinnerungen global an/aus (state.remindersEnabled, Default an)
  sh.querySelector("#setRemindToggle").addEventListener("change", (e) => {
    state.remindersEnabled = e.target.checked;
    save();
    showSnackbar(state.remindersEnabled ? "🔔 Erinnerungen eingeschaltet" : "🔕 Erinnerungen ausgeschaltet");
  });
  updateMobileNotifStatus(sh);
  sh.querySelector("#setNotifBtn").addEventListener("click", async () => {
    await requestNotifPermission();
    updateMobileNotifStatus(sh);
  });

  // Daten: Export / Import / Demo-Reset
  sh.querySelector("#setExport").addEventListener("click", exportJSON);
  sh.querySelector("#setImport").addEventListener("click", () => sh.querySelector("#setImportFile").click());
  sh.querySelector("#setImportFile").addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) importJSONFromFile(f);
    e.target.value = ""; // dieselbe Datei darf erneut gewählt werden
  });
  sh.querySelector("#setReset").addEventListener("click", async () => {
    const ok = await appDialog({
      title: "Demo-Daten zurücksetzen?",
      text: "Alle lokal gespeicherten Daten werden gelöscht und die App neu geladen.",
      confirmLabel: "Zurücksetzen",
      danger: true,
    });
    if (!ok) return;
    localStorage.removeItem(STORAGE_KEY);
    location.reload();
  });
}

// Import aus JSON-Datei (ersetzt den gesamten Bestand). Akzeptiert Mobile-
// Export (nackter State) sowie Desktop-Export (Wrapper mit data-Feld).
function importJSONFromFile(file) {
  const reader = new FileReader();
  reader.onload = async () => {
    let data;
    try { data = JSON.parse(reader.result); }
    catch { showSnackbar("❌ Datei ist kein gültiges JSON"); return; }
    const incoming = (data && data.data && Array.isArray(data.data.tasks)) ? data.data : data;
    if (!incoming || !Array.isArray(incoming.tasks) || !Array.isArray(incoming.lists)) {
      showSnackbar("❌ Datei enthält keine ToDo-Daten"); return; }
    const ok = await appDialog({
      title: "Importieren?",
      text: "Der komplette aktuelle Bestand (" + state.tasks.length + " Aufgaben, " +
        state.lists.length + " Projekte) wird ersetzt.",
      confirmLabel: "Importieren",
      danger: true,
    });
    if (!ok) return;
    state.tasks = incoming.tasks;
    state.lists = incoming.lists;
    state.labels = Array.isArray(incoming.labels) ? incoming.labels : [];
    state.view = "today"; state.filter = "open";
    save(); closeSheet(); render();
    showSnackbar("📥 Import abgeschlossen – " + state.tasks.length + " Aufgaben");
  };
  reader.onerror = () => showSnackbar("❌ Datei konnte nicht gelesen werden");
  reader.readAsText(file);
}

function render() {
  const c = $("#content");
  const view = state.view || "today";
  const projDetail = view.startsWith("project:") ? view.slice(8) : null;
  $("#appBarTitle").textContent = projDetail ? (listById(projDetail)?.name || "Projekt") : (TITLES[view] || "ToDo");

  // Zurück-Button nur in der Projekt-Detailansicht (MD3: Top-Level = kein Zurück)
  $("#backBtn").hidden = !projDetail;

  let html = "";
  if (projDetail) html = renderProjectDetail(projDetail);
  else if (view === "today") html = renderToday();
  else if (view === "upcoming") html = renderUpcoming();
  else if (view === "projects") html = renderProjects();

  const showFilters = (view === "today" || view === "upcoming" || !!projDetail);
  c.innerHTML = (showFilters ? filterChipsHTML() : "") + html;

  bindCards(c);
  if (showFilters) bindFilterBar(c);

  $("#backBtn").addEventListener("click", () => { state.view = "projects"; activeFilterId = null; save(); render(); });
  c.querySelectorAll("[data-proj]").forEach(r => r.addEventListener("click", () => {
    state.view = "project:" + r.dataset.proj; activeFilterId = null; save(); render();
  }));
  // Gespeicherte Filter (v0.9.8): Merken-Button, Anwenden (Zeile antippen),
  // Löschen (✕, Snackbar mit Rückgängig).
  c.querySelector("#saveFilterBtnMob")?.addEventListener("click", openMobileFilterSave);
  c.querySelectorAll("[data-fapply]").forEach(r => r.addEventListener("click", () => {
    applyMobileFilter((state.filters || []).find(f => f.id === r.dataset.fapply));
  }));
  c.querySelectorAll("[data-fdel]").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    deleteMobileFilter(b.dataset.fdel);
  }));
  c.querySelector("#newProjBtn")?.addEventListener("click", async () => {
    // Fix: öffnet bisher fälschlich den Task-Editor (openEditSheet) – es gab
    // auf Mobile überhaupt keine Möglichkeit, ein Projekt anzulegen.
    const name = ((await appDialog({
      title: "Neues Projekt",
      input: { type: "text" },
      confirmLabel: "Anlegen",
    })) || "").trim();
    if (!name) return;
    const id = uid();
    state.lists.push({ id, name, color: PROJ_COLORS[state.lists.length % PROJ_COLORS.length] });
    save();
    state.view = "project:" + id;
    render();
    showSnackbar(`Projekt „${name}" angelegt`);
  });
  c.querySelector("[data-addtolist]")?.addEventListener("click", (e) => openEditSheet(null, { listId: e.currentTarget.dataset.addtolist }));

  updateSelectBar();
}

function exportJSON() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "todo-mobile-export.json";
  a.click();
  // Revocation verzögert, damit der Download sicher anläuft
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  showSnackbar("Export gestartet ⬇️");
}

/* ============================================================
   Auswahl-Modus (Bulk-Editing, Phase 4)
   ============================================================ */
function toggleSelect(id) {
  selection.has(id) ? selection.delete(id) : selection.add(id);
  const card = document.querySelector(`[data-task="${id}"]`);
  card?.classList.toggle("selected", selection.has(id));
  updateSelectBar();
}
function updateSelectBar() {
  const bar = $("#selectBar");
  bar.hidden = !selectMode;
  // v0.9.8 Bugfix: Body-Klasse für den CSS-Offset der Snackbar, damit diese die
  // Auswahlleiste nicht verdeckt (siehe mobile.css: body.has-selectbar .snackbar).
  document.body.classList.toggle("has-selectbar", selectMode);
  if (selectMode) {
    bar.querySelector("#selectCount").textContent = selection.size + " ausgewählt";
    // Position/Breite übernimmt .select-bar in mobile.css (left:50% +
    // translateX(-50%); max-width: min(480px, 100%-24px)). Kein Inline-Transform:
    // calc(-50% + <negativ>px) wäre ungültiges CSS und würde vom Browser verworfen.
  }
  $("#fabBtn").style.display = selectMode ? "none" : "";
  // Settings-FAB mit ausblenden (v0.9.8): im Auswahl-Modus bleibt nur die Auswahlleiste
  $("#settingsBtn").style.display = selectMode ? "none" : "";
}
$("#selCancelBtn").addEventListener("click", () => { selectMode = false; selection.clear(); updateSelectBar(); render(); });
$("#selCheckBtn").addEventListener("click", () => {
  selection.forEach(id => { const t = findTask(id); if (t && !t.done) t.done = true; });
  selection.clear(); save(); render(); showSnackbar("✅ Abgehakt");
});
$("#selDueBtn").addEventListener("click", () => {
  let n = 0;
  selection.forEach(id => { const t = findTask(id); if (t) { t.due = todayStr(); n++; } });
  selection.clear(); save(); render(); showSnackbar(`📅 ${n} Aufgaben auf heute gesetzt`);
});
$("#selDeleteBtn").addEventListener("click", () => {
  if (!selection.size) { showSnackbar("Nichts ausgewählt"); return; }
  const removed = [];
  [...selection].forEach(id => {
    const t = findTask(id); if (!t) return;
    removed.push([state.tasks.indexOf(t), t]);
    state.tasks = state.tasks.filter(x => x.id !== id);
  });
  const count = removed.length;
  selection.clear(); save(); render();
  showSnackbar(`🗑️ ${count} gelöscht`, "Rückgängig", () => {
    removed.sort((a, b) => a[0] - b[0]).forEach(([i, t]) => state.tasks.splice(Math.min(i, state.tasks.length), 0, t));
    save(); render();
  });
});

/* ============================================================
   Task-Editor (Bottom Sheet, Phase 3)
   ============================================================ */
function openEditSheet(task, preset = {}) {
  const isNew = !task;
  const t = task || {
    id: uid(), title: "", desc: "", listId: preset.listId || null, due: preset.due || null,
    dueTime: null, time: null, remindAt: null, // v0.9.8: Erinnerungen
    priority: 0, done: false, labels: [], subtasks: [], comments: [], order: state.tasks.length,
    created: Date.now(),
  };
  const copy = JSON.parse(JSON.stringify(t));
  const dateLabel = () => copy.due ? parseISO(copy.due).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "long" }) : "Kein Datum";
  // Erinnerungstext für den Link-Button (leer => keine Erinnerung gesetzt)
  const remindText = () => copy.remindAt == null ? "Keine Erinnerung"
    : (remindLabel(copy) || (copy.remindAt + " Min. vorher"));

  const html = `
    <div class="sheet-handle"></div>
    <div class="sheet-head">
      <div class="sheet-title">${isNew ? "Neue Aufgabe" : "Aufgabe bearbeiten"}</div>
      <button class="icon-btn" data-close title="Schließen"><svg viewBox="0 0 24 24"><path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/></svg></button>
    </div>
    <div class="sheet-body">
      <textarea class="edit-title" id="edTitle" rows="2" placeholder="Titel">${escapeHtml(copy.title)}</textarea>

      <div class="edit-row"><span class="edit-ico">☑</span>
        <button class="link-btn" id="edDone">${copy.done ? "✅ Erledigt" : "Offen"}</button>
      </div>

      <div class="edit-row"><span class="edit-ico">📅</span>
        <button class="link-btn" id="edDue">${copy.due ? (dayDiff(copy.due, todayStr()) < 0 ? "⚠ " : "") + dateLabel() : dateLabel()}</button>
      </div>
      <div class="quick-dates">
        <button class="chip" data-qd="0">Heute</button>
        <button class="chip" data-qd="1">Morgen</button>
        <button class="chip" data-qd="7">+1 Woche</button>
        <button class="chip" data-qd="clear">Kein Datum</button>
      </div>

      <div class="edit-row"><span class="edit-ico">🕒</span>
        <button class="link-btn" id="edTime">${escapeHtml(copy.dueTime || copy.time || "Keine Zeit")}</button>
      </div>
      <div class="edit-row"><span class="edit-ico">🔔</span>
        <button class="link-btn" id="edRemind">${escapeHtml(remindText())}</button>
      </div>

      <div class="edit-row"><span class="edit-ico">🔁</span>
        <button class="link-btn" id="edRepeat">${repeatT(copy.repeat) || "Keine Wiederholung"}</button>
      </div>

      <div class="edit-row"><span class="edit-ico">🚩</span>
        <div class="prio-seg" id="edPrio">
          ${[0, 1, 2].map(p => `<button data-p="${p}" class="${copy.priority === p ? "active " + ({ 1: "p1", 2: "p2" }[p] || "") : ""}">${p === 0 ? "–" : p === 1 ? "🟡 Wichtig" : "🔴 Dringend"}</button>`).join("")}
        </div>
      </div>

      <div class="edit-row"><span class="edit-ico">📁</span>
        <select class="edit-select" id="edList">
          <option value="">Kein Projekt</option>
          ${state.lists.map(l => `<option value="${l.id}" ${copy.listId === l.id ? "selected" : ""}>${escapeHtml(l.icon || "")} ${escapeHtml(l.name)}</option>`).join("")}
        </select>
      </div>

      <div class="edit-row labels-row"><span class="edit-ico">🏷️</span>
        <div class="labels-pick" id="edLabels">
          ${state.labels.map(l => `<button class="pill label pick" data-lab="${l.id}" style="--c:${l.color}" data-on="${(copy.labels || []).includes(l.id) ? 1 : 0}">${escapeHtml(l.name)}</button>`).join("")}
        </div>
      </div>

      <div class="sheet-divider"></div>

      <div class="subtasks-head">Unteraufgaben <span id="edSubCount"></span></div>
      <div id="edSubList"></div>
      <div class="sub-add"><input id="edSubInput" placeholder="Unteraufgabe…"><button class="icon-btn" id="edSubAdd"><svg viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg></button></div>

      <div class="sheet-divider"></div>

      <div class="subtasks-head">Beschreibung</div>
      <textarea id="edDesc" rows="3" placeholder="Notizen…">${escapeHtml(copy.desc || "")}</textarea>

      <div class="sheet-divider"></div>

      <div class="subtasks-head">Kommentare</div>
      <div id="edComments"></div>
      <div class="sub-add"><input id="edCommentInput" placeholder="Kommentar schreiben…"><button class="icon-btn" id="edCommentAdd"><svg viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg></button></div>

      <div class="sheet-actions">
        ${!isNew ? `<button class="danger-btn" id="edDelete">Löschen</button>` : ""}
        <button class="primary-btn" id="edSave">Speichern</button>
      </div>
    </div>`;

  openSheet(html);
  const sh = $("#sheet");
  sh.querySelector("[data-close]").addEventListener("click", closeSheet);

  function refreshDue() {
    const el = sh.querySelector("#edDue");
    el.textContent = copy.due ? (dayDiff(copy.due, todayStr()) < 0 ? "⚠ " : "") + dateLabel() : "Kein Datum";
  }
  sh.querySelector("#edDue").addEventListener("click", () => {
    const input = document.createElement("input");
    input.type = "date"; input.value = copy.due || "";
    input.style.position = "fixed"; input.style.opacity = "0";
    document.body.appendChild(input);
    input.addEventListener("change", () => { copy.due = input.value || null; refreshDue(); });
    input.click();
  });
  sh.querySelectorAll("[data-qd]").forEach(b => b.addEventListener("click", () => {
    const v = b.dataset.qd;
    copy.due = v === "clear" ? null : fmtLocal(addDays(new Date(), Number(v)));
    refreshDue();
  }));

  // Uhrzeit (v0.9.8): dueTime ist die Erinnerungsbasis, `time` bleibt das
  // Anzeige-Feld – beide werden synchron gehalten (wie Desktop).
  sh.querySelector("#edTime").addEventListener("click", () => {
    const input = document.createElement("input");
    input.type = "time"; input.value = copy.dueTime || copy.time || "";
    input.style.position = "fixed"; input.style.opacity = "0";
    document.body.appendChild(input);
    input.addEventListener("change", () => {
      copy.dueTime = input.value || null;
      copy.time = input.value || null;
      sh.querySelector("#edTime").textContent = input.value || "Keine Zeit";
    });
    input.click();
  });

  // Erinnerung: Tippen zykelt durch die Optionen aus shared.js (REMIND_OPTIONS).
  const REMIND_CYCLE = [null].concat(REMIND_OPTIONS.map(o => o.v));
  sh.querySelector("#edRemind").addEventListener("click", () => {
    const cur = copy.remindAt == null ? null : copy.remindAt;
    let i = REMIND_CYCLE.indexOf(cur);
    if (i < 0) i = 0;
    copy.remindAt = REMIND_CYCLE[(i + 1) % REMIND_CYCLE.length];
    sh.querySelector("#edRemind").textContent = copy.remindAt == null ? "Keine Erinnerung"
      : (remindLabel(copy) || (copy.remindAt + " Min. vorher"));
  });

  sh.querySelector("#edRepeat").addEventListener("click", async () => {
    const cur = copy.repeat;
    const seq = [null, "daily", "weekly", "monthly", "every"];
    const key = (cur && typeof cur === "object") ? "every" : (cur || null);
    const next = seq[(seq.indexOf(key) + 1) % seq.length];
    if (next === "every") {
      const res = await appDialog({
        title: "Wiederholung",
        text: "Alle wie viele Tage wiederholen?",
        input: { type: "number", value: "3" },
      });
      if (res === null) return; // abgebrochen: nichts ändern
      copy.repeat = { every: "daily", n: Math.max(1, parseInt(res, 10) || 3) };
    } else copy.repeat = next;
    sh.querySelector("#edRepeat").textContent = repeatT(copy.repeat) || "Keine Wiederholung";
  });

  sh.querySelector("#edPrio").addEventListener("click", (e) => {
    const b = e.target.closest("[data-p]"); if (!b) return;
    copy.priority = Number(b.dataset.p);
    sh.querySelectorAll("#edPrio [data-p]").forEach(x => {
      x.classList.remove("active", "p1", "p2");
      if (Number(x.dataset.p) === copy.priority) { x.classList.add("active"); if (copy.priority > 0) x.classList.add(copy.priority === 2 ? "p2" : "p1"); }
    });
  });

  sh.querySelector("#edLabels").addEventListener("click", (e) => {
    const b = e.target.closest("[data-lab]"); if (!b) return;
    const id = b.dataset.lab;
    copy.labels = copy.labels || [];
    const i = copy.labels.indexOf(id);
    i >= 0 ? copy.labels.splice(i, 1) : copy.labels.push(id);
    b.dataset.on = i >= 0 ? 0 : 1;
  });

  sh.querySelector("#edDone").addEventListener("click", () => {
    copy.done = !copy.done;
    sh.querySelector("#edDone").textContent = copy.done ? "✅ Erledigt" : "Offen";
  });

  const subList = sh.querySelector("#edSubList");
  function renderSubs() {
    copy.subtasks = copy.subtasks || [];
    subList.innerHTML = copy.subtasks.map(s => `
      <div class="sub-row" data-sub="${s.id}">
        <button class="md-check sm ${s.done ? "on" : ""}" data-subtoggle="${s.id}"></button>
        <span class="sub-title ${s.done ? "done" : ""}">${escapeHtml(s.title)}</span>
        <button class="icon-btn sm" data-subdel="${s.id}"><svg viewBox="0 0 24 24"><path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg></button>
      </div>`).join("");
    sh.querySelector("#edSubCount").textContent = copy.subtasks.length ? `(${copy.subtasks.filter(s => s.done).length}/${copy.subtasks.length})` : "";
  }
  renderSubs();
  subList.addEventListener("click", (e) => {
    const tg = e.target.closest("[data-subtoggle]");
    if (tg) { const s = copy.subtasks.find(x => x.id === tg.dataset.subtoggle); if (s) s.done = !s.done; renderSubs(); return; }
    const del = e.target.closest("[data-subdel]");
    if (del) { copy.subtasks = copy.subtasks.filter(x => x.id !== del.dataset.subdel); renderSubs(); }
  });
  const subInput = sh.querySelector("#edSubInput");
  const addSub = () => {
    const v = subInput.value.trim(); if (!v) return;
    copy.subtasks.push({ id: uid(), title: v, done: false });
    subInput.value = ""; renderSubs(); subInput.focus();
  };
  sh.querySelector("#edSubAdd").addEventListener("click", addSub);
  subInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addSub(); } });

  const comList = sh.querySelector("#edComments");
  function renderComments() {
    copy.comments = copy.comments || [];
    comList.innerHTML = copy.comments.map(cm => `
      <div class="comment"><div>${escapeHtml(cm.text)}</div><div class="comment-meta">${new Date(cm.ts).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</div></div>`).join("")
      || `<div class="task-meta" style="padding:4px 2px">Noch keine Kommentare.</div>`;
  }
  renderComments();
  const comInput = sh.querySelector("#edCommentInput");
  const addCom = () => {
    const v = comInput.value.trim(); if (!v) return;
    copy.comments.push({ id: uid(), text: v, ts: Date.now() });
    comInput.value = ""; renderComments(); comInput.focus();
  };
  sh.querySelector("#edCommentAdd").addEventListener("click", addCom);
  comInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addCom(); } });

  sh.querySelector("#edDelete")?.addEventListener("click", () => {
    const delId = copy.id;
    closeSheet();
    setTimeout(() => deleteTask(delId), 300);
  });

  sh.querySelector("#edSave").addEventListener("click", () => {
    const title = sh.querySelector("#edTitle").value.trim();
    if (!title) { sh.querySelector("#edTitle").focus(); showSnackbar("Bitte einen Titel eingeben"); return; }
    copy.title = title;
    copy.desc = sh.querySelector("#edDesc").value;
    copy.listId = sh.querySelector("#edList").value || null;
    if (isNew) {
      if (!copy.created) copy.created = Date.now();
      state.tasks.push(copy);
    } else {
      // Absicherung: Task könnte zwischenzeitlich gelöscht worden sein
      const existing = findTask(copy.id);
      if (existing) Object.assign(existing, copy);
    }
    save(); closeSheet(); render();
    showSnackbar(isNew ? "➕ Aufgabe erstellt" : "💾 Gespeichert");
  });

  setTimeout(() => sh.querySelector("#edTitle").focus(), 350);
}

/* ---------- Task-Detail-Sheet ---------- */
function openTaskSheet(id) {
  const t = findTask(id); if (!t) return;
  const list = listById(t.listId);
  const pm = prioMeta(t.priority);
  const overdue = t.due && !t.done && t.due < todayStr();
  const subs = t.subtasks || [];
  const html = `
    <div class="sheet-handle"></div>
    <div class="sheet-head">
      <div class="sheet-title detail-title ${t.done ? "done" : ""}">${escapeHtml(t.title)}</div>
      <button class="icon-btn" data-close><svg viewBox="0 0 24 24"><path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/></svg></button>
    </div>
    <div class="sheet-body">
      <button class="detail-check-row" id="detCheck">
        <span class="md-check ${t.done ? "on" : ""}"></span>
        <span>${t.done ? "Erledigt – antippen zum Wiederöffnen" : "Antippen zum Abhaken"}</span>
      </button>

      <div class="detail-grid">
        <div class="detail-item"><span class="edit-ico">📁</span><span>${list ? escapeHtml(list.icon || "") + " " + escapeHtml(list.name) : "Kein Projekt"}</span></div>
        <div class="detail-item ${overdue ? "overdue" : ""}"><span class="edit-ico">📅</span><span>${t.due ? (overdue ? "⚠ Überfällig · " : "") + parseISO(t.due).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "long" }) : "Kein Datum"}</span></div>
        ${t.repeat ? `<div class="detail-item"><span class="edit-ico">🔁</span><span>${repeatT(t.repeat)}</span></div>` : ""}
        ${(t.remindAt != null && (t.dueTime || t.time)) ? `<div class="detail-item"><span class="edit-ico">🔔</span><span>Erinnerung · ${escapeHtml(remindLabel(t) || "")}</span></div>` : ""}
        ${pm ? `<div class="detail-item"><span class="edit-ico">🚩</span><span>${pm.t}</span></div>` : ""}
        ${(t.labels || []).length ? `<div class="detail-item"><span class="edit-ico">🏷️</span><span class="labels-pick">${t.labels.map(id => { const l = labelById(id); return l ? `<span class="pill label" style="--c:${l.color}">${escapeHtml(l.name)}</span>` : ""; }).join("")}</span></div>` : ""}
      </div>

      ${t.desc ? `<div class="sheet-divider"></div><div class="subtasks-head">Beschreibung</div><div class="detail-desc">${escapeHtml(t.desc)}</div>` : ""}

      ${subs.length ? `<div class="sheet-divider"></div><div class="subtasks-head">Unteraufgaben (${subs.filter(s => s.done).length}/${subs.length})</div>
        ${subs.map(s => `<div class="sub-row"><button class="md-check sm ${s.done ? "on" : ""}" data-detsub="${s.id}"></button><span class="sub-title ${s.done ? "done" : ""}">${escapeHtml(s.title)}</span></div>`).join("")}` : ""}

      ${(t.comments || []).length ? `<div class="sheet-divider"></div><div class="subtasks-head">Kommentare</div>
        ${t.comments.map(cm => `<div class="comment"><div>${escapeHtml(cm.text)}</div><div class="comment-meta">${new Date(cm.ts).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</div></div>`).join("")}` : ""}

      <div class="sheet-actions">
        <button class="chip" id="detEdit">✏️ Bearbeiten</button>
      </div>
    </div>`;
  openSheet(html);
  const sh = $("#sheet");
  sh.querySelector("[data-close]").addEventListener("click", closeSheet);
  sh.querySelector("#detCheck").addEventListener("click", () => { closeSheet(); setTimeout(() => toggleDone(id), 280); });
  sh.querySelectorAll("[data-detsub]").forEach(b => b.addEventListener("click", () => {
    const s = (t.subtasks || []).find(x => x.id === b.dataset.detsub);
    if (s) { s.done = !s.done; save(); closeSheet(); setTimeout(() => openTaskSheet(id), 280); }
  }));
  sh.querySelector("#detEdit").addEventListener("click", () => openEditSheet(JSON.parse(JSON.stringify(t))));
}

/* ---------- FAB ---------- */
const fab = $("#fabBtn");
fab.addEventListener("click", () => openEditSheet(null, { due: state.view === "today" ? todayStr() : null }));
// Settings-FAB (v0.9.8): ersetzt den alten „Mehr"-Tab
$("#settingsBtn").addEventListener("click", openSettingsSheet);

/* ---------- Navigation ---------- */
document.querySelectorAll(".nav-item").forEach(btn => {
  btn.addEventListener("click", () => {
    if (selectMode) { selectMode = false; selection.clear(); }
    state.view = btn.dataset.nav; activeFilterId = null; save();
    document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b === btn));
    render();
  });
});

/* ---------- Top App Bar Elevation ---------- */
$("#content").addEventListener("scroll", (e) => {
  $("#appBar").classList.toggle("elevated", e.target.scrollTop > 4);
});

/* ---------- Erinnerungen (v0.9.8) ---------- */
// Scheduler: alle 30 s + ein Check direkt beim Start (analog Desktop).
// Wichtig (Doku): Erinnerungen feuern NUR, solange die App geöffnet ist –
// kein Push, kein Backend, kein Service-Worker (bewusste Prototyp-Grenze).
// Gefeierte Erinnerungen liegen in einem eigenen Storage-Key (nicht im State).
const REMIND_FIRED_KEY = "todo-mobile-reminders-fired-v1";
let firedReminders = loadFiredReminders(REMIND_FIRED_KEY);
let remindTimer = null;

// Browser-Benachrichtigungen verfügbar/erlaubt?
function notifAvailable() { return typeof Notification !== "undefined"; }
function notifPermission() { return notifAvailable() ? Notification.permission : "denied"; }
async function requestNotifPermission() {
  if (!notifAvailable()) return "denied";
  if (Notification.permission !== "default") return Notification.permission;
  try { return await Notification.requestPermission(); } catch (e) { return Notification.permission; }
}

function mobileRemindBody(task) {
  const parts = [];
  if (task.due) {
    const d = parseISO(task.due);
    parts.push(d.toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "short" }));
    const tm = task.dueTime || task.time;
    if (tm) parts.push(tm);
  }
  const rl = remindLabel(task);
  if (rl) parts.push(rl);
  return parts.join(" · ");
}

// Eine fällige Erinnerung ausgeben: Notification API, sonst Snackbar-Fallback.
function fireReminder(task) {
  const body = mobileRemindBody(task);
  if (notifPermission() === "granted") {
    try {
      new Notification("⏰ " + task.title, { body: body || undefined, tag: "todo-mobile-remind-" + task.id });
      return;
    } catch (e) { /* z. B. iOS ohne Service-Worker → Fallback unten */ }
  }
  showSnackbar("⏰ " + task.title + (body ? " · " + body : ""), "Öffnen", () => openTaskSheet(task.id));
}

function tickReminders() {
  if (state.remindersEnabled === false) return; // im Einstellungs-Sheet ausgeschaltet
  const due = checkReminders(state.tasks, firedReminders,
    () => saveFiredReminders(REMIND_FIRED_KEY, firedReminders));
  due.forEach(fireReminder);
}

function startReminderScheduler() {
  if (remindTimer) return; // nur einmal starten
  remindTimer = setInterval(tickReminders, 30000);
  tickReminders(); // Check direkt beim Start (überfällige Erinnerungen sofort)
}

/* ---------- Init ---------- */
applyTheme();
window.addEventListener("resize", () => updateSelectBar());
const activeNav = document.querySelector(`.nav-item[data-nav="${(state.view || "today").split(":")[0]}"]`);
if (activeNav) document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b === activeNav));
render();
startReminderScheduler();

// ---------- Test-/Debug-Haken ----------
// Wird von tests/headless.html benutzt (siehe Kommentar in app.js).
// Produktions-Logik hängt nicht an diesem Objekt.
window.__todo = {
  get state() { return state; },
  advance: () => advanceRecurringTasks(state, save),
  repeatT,
  remind: {
    tick: tickReminders,
    fired: () => firedReminders,
    key: REMIND_FIRED_KEY,
    permission: notifPermission,
    requestPermission: requestNotifPermission,
    fire: fireReminder,
  },
  settings: {
    open: openSettingsSheet,
    close: closeSheet,
    setTheme: (m) => { state.theme = m; save(); applyTheme(); },
    themeMode,
  },
  // Gespeicherte Filter (v0.9.8): Test-/Debug-Zugriff ohne eval (CSP)
  filters: {
    list: () => state.filters || [],
    add: addMobileFilter,
    apply: applyMobileFilter,
    del: deleteMobileFilter,
    active: () => activeFilterId,
    snapshot: mobileFilterSnapshot,
    desc: mobileFilterDesc,
  },
};
