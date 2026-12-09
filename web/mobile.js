/* ============================================================
   ToDo Mobile – Prototyp (Phase 2–5)
   Material Design 3 · Eigene Mobile-Logik – Desktop bleibt unberührt.
   Daten: localStorage-Key "todo-mobile-v1" (getrennt vom Desktop).
   ============================================================ */
"use strict";

window.APP_VERSION = "v0.9.7";
const STORAGE_KEY = "todo-mobile-v1";

/* ---------- helpers ---------- */
const $ = (sel) => document.querySelector(sel);
const uid = () => Math.random().toString(36).slice(2, 10);
const fmtLocal = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const todayStr = () => fmtLocal(new Date());
const parseISO = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const dayDiff = (a, b) => Math.round((parseISO(a) - parseISO(b)) / 86400000);
const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dueShort = (iso) => { const d = parseISO(iso); return d.toLocaleDateString("de-DE", { day: "numeric", month: "short" }); };
const prioMeta = (p) => ({ 2: { t: "Dringend", c: "p2" }, 1: { t: "Wichtig", c: "p1" } }[p] || null);
const M_DAYS_SHORT = ["So.", "Mo.", "Di.", "Mi.", "Do.", "Fr.", "Sa."];
// Wiederholung wie Desktop: { every: "daily"|"weekly"|"monthly", n, weekdays? };
// Strings ("daily"…) und Alt-Form { n } bleiben abwärtskompatibel.
const repeatT = (r) => {
  if (!r) return "";
  const rep = typeof r === "string" ? { every: r, n: 1 } : (r.every ? r : { every: "daily", n: r.n || 1 });
  const n = Math.max(1, rep.n || 1);
  const base = { daily: "Täglich", weekly: "Wöchentlich", monthly: "Monatlich" }[rep.every];
  if (!base) return "";
  let s = n <= 1 ? base : "Alle " + n + " " + (rep.every === "weekly" ? "Wochen" : rep.every === "monthly" ? "Monate" : "Tage");
  if (rep.every === "weekly" && rep.weekdays && rep.weekdays.length) {
    s += " – " + rep.weekdays.slice().sort((a, b) => a - b).map(d => M_DAYS_SHORT[d] || "?").join(", ");
  }
  return s;
};

/* ---------- Demo-Daten (Phase 5: angereichert) ---------- */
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
const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

/* ---------- Session-Zustand (nicht persistiert) ---------- */
let query = "";
let selection = new Set();     // IDs im Bulk-Auswahlmodus
let selectMode = false;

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

/* ---------- Theme ---------- */
function applyTheme() {
  document.body.dataset.theme = state.theme || "light";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = (state.theme === "dark") ? "#141218" : "#f3edf7";
}
$("#themeBtn").addEventListener("click", () => {
  state.theme = (state.theme === "dark") ? "light" : "dark";
  save(); applyTheme();
});

/* ---------- Suche ---------- */
$("#searchToggleBtn").addEventListener("click", () => {
  const w = $("#searchWrap");
  w.hidden = !w.hidden;
  if (!w.hidden) $("#mobileSearch").focus();
  else { $("#mobileSearch").value = ""; query = ""; render(); }
});
$("#mobileSearch").addEventListener("input", (e) => { query = e.target.value.toLowerCase(); render(); });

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

// Wie Desktop (app.js nextDueDate): String-Repeat ("daily"…) und Alt-Form { n } normalisieren,
// Wochentage + Monats-Overflow (31.1. + 1 Monat → letzter Feb-Tag) korrekt behandeln.
function nextDueDate(oldDueIso, rep) {
  if (!rep) return null;
  const r = typeof rep === "string" ? { every: rep, n: 1 } : (rep.every ? rep : { every: "daily", n: rep.n || 1 });
  const base = parseISO(oldDueIso || todayStr());
  const n = Math.max(1, r.n || 1);
  let d;
  if (r.every === "daily") d = addDays(base, n);
  else if (r.every === "weekly") {
    d = addDays(base, 7 * n);
    if (r.weekdays && r.weekdays.length) {
      let tries = 0; // nächster passender Wochentag, streng nach dem alten Datum
      while (!r.weekdays.includes(d.getDay()) && tries < 40) { d = addDays(d, 1); tries++; }
    }
  } else {
    // monatlich: gleicher Tag im n-ten Monat (31.1. + 1 Monat → letzter Feb-Tag)
    d = new Date(base.getFullYear(), base.getMonth() + n, base.getDate());
    if (d.getDate() !== base.getDate()) d = new Date(base.getFullYear(), base.getMonth() + n + 1, 0);
  }
  return fmtLocal(d);
}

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
const TITLES = { today: "Heute", upcoming: "Geplant", projects: "Projekte", more: "Mehr" };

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
  c.querySelectorAll("[data-filter]").forEach(b => b.addEventListener("click", () => {
    state.filter = b.dataset.filter; save(); render();
  }));
  const pf = c.querySelector("#prioFilter");
  if (pf) pf.addEventListener("change", () => { state.prioFilter = pf.value; save(); render(); });
  const ss = c.querySelector("#sortSelect");
  if (ss) ss.addEventListener("change", () => { state.sort = ss.value; save(); render(); });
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
  let html = state.lists.map(l => {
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

function renderMore() {
  const openCount = state.tasks.filter(t => !t.done).length;
  return `
    <div class="proj-row" id="moreTheme"><span class="proj-avatar">🌙</span><div style="flex:1"><div class="proj-name">Dark Mode</div><div class="task-meta">Aktuell: ${state.theme === "dark" ? "Ein" : "Aus"}</div></div><svg class="chev" viewBox="0 0 24 24"><path d="M8.6 16.6 13.2 12 8.6 7.4 10 6l6 6-6 6z"/></svg></div>
    <div class="proj-row" id="moreReset"><span class="proj-avatar">♻️</span><div style="flex:1"><div class="proj-name">Demo-Daten zurücksetzen</div><div class="task-meta">${openCount} offene Aufgaben</div></div><svg class="chev" viewBox="0 0 24 24"><path d="M8.6 16.6 13.2 12 8.6 7.4 10 6l6 6-6 6z"/></svg></div>
    <div class="proj-row" id="moreExport"><span class="proj-avatar">⬇️</span><div style="flex:1"><div class="proj-name">Daten exportieren (JSON)</div><div class="task-meta">Alles in einer Datei</div></div><svg class="chev" viewBox="0 0 24 24"><path d="M8.6 16.6 13.2 12 8.6 7.4 10 6l6 6-6 6z"/></svg></div>
    <div class="more-footer">Prototyp ${window.APP_VERSION}<br>Material Design 3 · ${new Date().toLocaleDateString("de-DE")}<br>Daten: localStorage („${STORAGE_KEY}“)</div>`;
}

function render() {
  const c = $("#content");
  const view = state.view || "today";
  const projDetail = view.startsWith("project:") ? view.slice(8) : null;
  $("#appBarTitle").textContent = projDetail ? (listById(projDetail)?.name || "Projekt") : (TITLES[view] || "ToDo");

  // Zurück-Button nur in der Projekt-Detailansicht (MD3: Top-Level = kein Zurück)
  $("#backBtn").hidden = !projDetail;
  $("#searchToggleBtn").hidden = (view === "more");

  let html = "";
  if (projDetail) html = renderProjectDetail(projDetail);
  else if (view === "today") html = renderToday();
  else if (view === "upcoming") html = renderUpcoming();
  else if (view === "projects") html = renderProjects();
  else if (view === "more") html = renderMore();

  const showFilters = (view === "today" || view === "upcoming" || !!projDetail);
  c.innerHTML = (showFilters ? filterChipsHTML() : "") + html;

  bindCards(c);
  if (showFilters) bindFilterBar(c);

  $("#backBtn").addEventListener("click", () => { state.view = "projects"; save(); render(); });
  c.querySelectorAll("[data-proj]").forEach(r => r.addEventListener("click", () => {
    state.view = "project:" + r.dataset.proj; save(); render();
  }));
  c.querySelector("#newProjBtn")?.addEventListener("click", () => openEditSheet(null));
  c.querySelector("[data-addtolist]")?.addEventListener("click", (e) => openEditSheet(null, { listId: e.currentTarget.dataset.addtolist }));
  c.querySelector("#moreTheme")?.addEventListener("click", () => { state.theme = state.theme === "dark" ? "light" : "dark"; save(); applyTheme(); render(); });
  c.querySelector("#moreReset")?.addEventListener("click", async () => {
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
  c.querySelector("#moreExport")?.addEventListener("click", exportJSON);

  updateSelectBar();
}

function exportJSON() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "todo-mobile-export.json";
  a.click();
  URL.revokeObjectURL(a.href);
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
  if (selectMode) {
    bar.querySelector("#selectCount").textContent = selection.size + " ausgewählt";
    // Actionsleiste über der Bottom-Nav, in der 480px-App-Spalte zentriert
    bar.style.left = "50%";
    bar.style.right = "auto";
    bar.style.transform = `translateX(calc(-50% + ${Math.min(0, window.innerWidth - 480) / 2}px))`;
    bar.style.maxWidth = Math.min(480, window.innerWidth - 24) + "px";
  }
  $("#fabBtn").style.display = selectMode ? "none" : "";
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
    priority: 0, done: false, labels: [], subtasks: [], comments: [], order: state.tasks.length,
    created: Date.now(),
  };
  const copy = JSON.parse(JSON.stringify(t));
  const dateLabel = () => copy.due ? parseISO(copy.due).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "long" }) : "Kein Datum";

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
      Object.assign(findTask(copy.id), copy);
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

/* ---------- Navigation ---------- */
document.querySelectorAll(".nav-item").forEach(btn => {
  btn.addEventListener("click", () => {
    if (selectMode) { selectMode = false; selection.clear(); }
    state.view = btn.dataset.nav; save();
    document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b === btn));
    render();
  });
});

/* ---------- Top App Bar Elevation ---------- */
$("#content").addEventListener("scroll", (e) => {
  $("#appBar").classList.toggle("elevated", e.target.scrollTop > 4);
});

/* ---------- Init ---------- */
applyTheme();
window.addEventListener("resize", () => updateSelectBar());
const activeNav = document.querySelector(`.nav-item[data-nav="${(state.view || "today").split(":")[0]}"]`);
if (activeNav) document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b === activeNav));
render();
