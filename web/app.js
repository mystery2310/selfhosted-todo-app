// ---------- State ----------
const STORAGE_KEY = "todo-prototyp-v1";

window.APP_VERSION = "v0.9.8";

// uid, fmtLocal, todayStr, parseISO, addDays, startOfWeek: siehe shared.js
// (wird vor app.js geladen – gemeinsame Kernlogik mit mobile.js).
// Lesbares Datum für die Anzeige: „Heute“, „Morgen“, Wochentag, sonst „5. Dez.“ (+ Uhrzeit falls vorhanden)
function humanDue(iso, task) {
  const base = humanDueBase(iso);
  return task && task.time ? base + " · " + task.time : base;
}
function humanDueBase(iso) {
  const d = parseISO(iso);
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const diff = Math.round((d - now) / 86400000);
  if (diff === 0) return "Heute";
  if (diff === 1) return "Morgen";
  if (diff === -1) return "Gestern";
  if (diff > 1 && diff < 7) return FULL_DAYS[d.getDay()];
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.getDate() + ". " + MONTH_SHORT[d.getMonth()] + (sameYear ? "" : " " + d.getFullYear());
}
// ---------- Wiederkehrende Aufgaben (Repeat) ----------
// repeat = { every: "daily"|"weekly"|"monthly", n: 1, weekdays?: [0..6] }
// normalizeRepeat, repeatLabel, nextDueDate, advanceRecurringTasks: siehe shared.js
// Wiederholungs-Icon: kreisender Pfeil als Inline-SVG im App-Design
// (statt Emoji – currentColor, damit es sich an Dark Mode & erledigte Tasks anpasst)
function repeatIcon() {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "12");
  svg.setAttribute("height", "12");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  // Feather-„repeat“-Pfad: zwei Pfeile, die sich im Uhrzeigersinn kreisen
  const ns = "http://www.w3.org/2000/svg";
  const p1 = document.createElementNS(ns, "path");
  p1.setAttribute("d", "M17 2.1l4 4-4 4");
  const p2 = document.createElementNS(ns, "path");
  p2.setAttribute("d", "M3 12V9a4 4 0 0 1 4-4h14");
  const p3 = document.createElementNS(ns, "path");
  p3.setAttribute("d", "M7 21.9l-4-4 4-4");
  const p4 = document.createElementNS(ns, "path");
  p4.setAttribute("d", "M21 12v3a4 4 0 0 1-4 4H3");
  svg.append(p1, p2, p3, p4);
  return svg;
}

// Naechste Faelligkeit nach einer erledigten Wiederholung (aus dem alten Datum)
// Abhaken: normale Aufgabe => done; wiederholende => naechste Instanz entsteht
function toggleTask(task) {
  let copy = null; // bei Wiederholern: neu erzeugte Instanz – als Rückgabe für Undos (z. B. Bulk-Erledigt)
  if (!task.done) {
    if (task.repeat) {
      const nd = nextDueDate(task.due, task.repeat);
      copy = JSON.parse(JSON.stringify(task));
      copy.id = uid();
      copy.due = nd || task.due;
      copy.done = false;
      copy.order = (task.order ?? 0) - 0.5; // direkt vor die alte Aufgabe
      copy.subtasks = [];
      copy.comments = [];
      task.done = true;
      state.tasks.push(copy);
      showToast("Wiederholung: nächste Instanz erzeugt ✓", () => {
        state.tasks = state.tasks.filter(x => x.id !== copy.id);
        task.done = false;
        save(); render();
      }, 6000);
    } else {
      task.done = true;
    }
  } else {
    task.done = false;
  }
  save(); render();
}
// FULL_DAYS/MONTH_NAMES/MONTH_SHORT: siehe shared.js

function seedState() {
  const t = todayStr();
  const tomorrow = fmtLocal(addDays(new Date(), 1));
  const yesterday = fmtLocal(addDays(new Date(), -1));
  const lists = [
    { id: "l1", name: "Privat", color: "#7c3aed" },
    { id: "l2", name: "Arbeit", color: "#2563eb" },
  ];
  const labels = [
    { id: "lb1", name: "Zuhause", color: "#16a34a" },
    { id: "lb2", name: "Wichtig", color: "#dc2626" },
  ];
  const tasks = [
    { id: uid(), title: "Prototyp anklicken & ausprobieren", desc: "Alles wird lokal gespeichert. Reload überlebt!", listId: null, due: t, priority: 2, done: false, labels: ["lb1"] },
    { id: uid(), title: "Einkaufsliste machen", desc: "", listId: "l1", due: tomorrow, priority: 1, done: false, labels: ["lb1"], subtasks: [{ id: uid(), title: "Gemüse", done: false }, { id: uid(), title: "Kaffee", done: true }] },
    { id: uid(), title: "Wochenreport schreiben", desc: "Kurze Zusammenfassung der Fortschritte.", listId: "l2", due: t, priority: 2, done: false, labels: ["lb2"] },
    { id: uid(), title: "Steuerunterlagen sortieren", desc: "", listId: "l1", due: yesterday, priority: 1, done: false, labels: [] },
    { id: uid(), title: "Git-Repo für die App anlegen", desc: "", listId: "l2", due: null, priority: 0, done: true, labels: [], subtasks: [] },
  ];
  tasks.forEach((task, i) => task.order = i);
  return { lists, tasks, labels, view: "all", filter: "open", mode: "list", calView: "week", calAnchor: t, sort: "manual", prioFilter: "all", labelFilter: "all" };
}

const SCHEMA_VERSION = 1;
// Migrations-Hook für künftige Shape-Änderungen des Stored State
// (localStorage unter Tauri + SQLite-Blob). Aktuell: nur Versionsstempel.
function migrateState(s) {
  if (!s || typeof s !== "object") return s;
  // Platz für künftig, z. B.: if (s.schema < 2) { /* ... */ }
  s.schema = SCHEMA_VERSION;
  return s;
}

let state;
function initState(persistedJson) {
  try {
    // Reihenfolge: Tauri/SQLite (persistedJson) -> localStorage-Cache -> Seed
    state = (persistedJson != null ? JSON.parse(persistedJson) : null)
      || JSON.parse(localStorage.getItem(STORAGE_KEY))
      || seedState();
  } catch { state = seedState(); }
  state = migrateState(state);
  state.mode = state.mode || "list";
  state.calView = state.calView || "week";
  state.calAnchor = state.calAnchor || todayStr();
  state.noDateOpen = !!state.noDateOpen;
  state.labels = state.labels || [];
  state.sort = state.sort || "manual";
  state.prioFilter = state.prioFilter || "all";
  state.doneOpen = true; // "Erledigt"-Sektion: beim Laden immer ausgeklappt (wie angefragt)
  state.sortCol = state.sortCol || null; // Kopfzeilen-Sortierung (prio/due/proj/labels/created)
  state.sortDir = state.sortDir || 1; // 1 = aufsteigend, -1 = absteigend
  state.colWidths = state.colWidths || { desc: 220, due: 88, proj: 120, labels: 140 }; // resizebare Spalten
  state.doneCols = state.doneCols || {};
  state.labelFilter = state.labelFilter || "all";
  // Gespeicherte Filter (v0.9.8): [{id, name, view, chip, prio, label, sort, search}]
  state.filters = Array.isArray(state.filters) ? state.filters : [];
  // Erinnerungen (v0.9.8): standardmäßig an; Aus über das Einstellungs-Menü.
  state.remindersEnabled = state.remindersEnabled !== false;
  // Sanitize: alter/unbekannter State mit unbekanntem View -> zurueck zu "all".
  // (Muss hierhin und nicht als Top-Level-Code in events.js: dort lief der
  // Zugriff auf state.view noch vor initState() -> TypeError, der DAMIT alle
  // Event-Listener + den Boot getoetet hat = "keine Buttons funktionieren")
  if (!["all", "today", "overdue", "inbox", "upcoming"].includes(state.view) &&
      !(state.lists || []).some(l => l.id === state.view)) {
    state.view = "all";
  }
  // Auswahl & Auswahl-Modus sind UI-Zustand, kein Datenbestand:
  // beim Laden immer frisch starten (sonst bleibt der Modus haften und
  // Klicks öffnen Tasks nicht mehr, sondern wählen sie aus)
  state.selection = {};
  state.selectMode = false;

  // Wiederholer: überfällige Instanzen beim Start auf das nächste Datum ziehen
  if (state.tasks) advanceRecurringTasks(state, save);
}

function save() {
  const json = JSON.stringify(state);
  try { localStorage.setItem(STORAGE_KEY, json); } catch { /* Cache-Vollstand egal, Backend ist maßgeblich */ }
  if (window.todoBackendSave) window.todoBackendSave(json);
}

let searchQuery = "";
let dragId = null;
let editingId = null;
// Aktuell angewandter gespeicherter Filter (v0.9.8). Kein Datenbestand, sondern
// UI-Markierung: wird beim Laden verworfen (Suchtext überlebt einen Reload nicht)
// und gehoben, sobald die Filter manuell geändert werden.
let activeFilterId = null;

// ---------- View helpers ----------
const $ = sel => document.querySelector(sel);

function isInView(task) {
  if (state.view === "all") return true;
  if (state.view === "inbox") return !task.listId;
  if (state.view === "today") return task.due === todayStr();
  if (state.view === "upcoming") return !!task.due && task.due >= todayStr(); // Geplant (Todoist-Modell): nur datierte Aufgaben, heute + Zukunft
  if (state.view === "overdue") return task.due && task.due < todayStr();
  return task.listId === state.view; // eigenes Projekt
}

// ---------- Quick Add Parser (Mini-Tokens, inspiriert von Todoist) ----------
// "Report morgen !2 @Arbeit" → { title, due, priority, listId, hints }
const WEEKDAYS = { sonntag: 0, montag: 1, dienstag: 2, mittwoch: 3, donnerstag: 4, freitag: 5, samstag: 6 };

let taskTime = null;
function parseQuickAdd(raw) {
  const hints = [];
  window._quickLabels = [];
  taskTime = null;
  let title = " " + raw + " ";
  let due = null, priority = null, listId = null;
  let repeat = null;

  // Wochentags-Namen (deutsch + englisch) – für nackte Wochentage und „nächsten <Tag>"
  const ALL_DAYS = Object.assign({}, WEEKDAYS, { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 });

  // Relative Daten (VOR der Wiederholung, sonst matcht "in 3 taggen" den Repeat-Regex):
  // "nächsten Montag" · "in 3 taggen" · "+2"
  let relM;
  if ((relM = title.match(new RegExp("\\s(?:am\\s+)?n(?:ä|ae)chste[ns]?\\s+(" + Object.keys(ALL_DAYS).join("|") + ")\\b", "i")))) {
    // „nächsten Montag" → nächster Montag, strikt Zukunft (heute Montag → +7)
    const target = ALL_DAYS[relM[1].toLowerCase()];
    let diff = (target - new Date().getDay() + 7) % 7;
    if (diff === 0) diff = 7;
    due = fmtLocal(addDays(new Date(), diff));
    hints.push({ type: "date", label: "Nächster " + relM[1][0].toUpperCase() + relM[1].slice(1) });
    title = title.replace(relM[0], " ");
  } else if ((relM = title.match(/\sin\s+(\d+)\s*(tagg?(?:e|en|es)?|woche(?:n)?|monat(?:e|en)?)\b/i))) {
    // „in 3 taggen" / „in 2 wochen" / „in 1 monat" (Monate mit Clamping via nextDueDate)
    const n = Math.max(1, parseInt(relM[1], 10));
    const unit = relM[2].toLowerCase();
    if (/tag/.test(unit)) due = fmtLocal(addDays(new Date(), n));
    else if (/woche/.test(unit)) due = fmtLocal(addDays(new Date(), 7 * n));
    else due = nextDueDate(todayStr(), { every: "monthly", n });
    const unitWord = /tag/.test(unit) ? (n === 1 ? "Tag" : "Tagen")
      : /woche/.test(unit) ? (n === 1 ? "Woche" : "Wochen")
      : (n === 1 ? "Monat" : "Monaten");
    hints.push({ type: "date", label: "In " + n + " " + unitWord });
    title = title.replace(relM[0], " ");
  } else if ((relM = title.match(/(?:^|\s)\+(\d{1,3})\b/))) {
    // „+2" → in 2 Tagen
    const n = Math.max(1, parseInt(relM[1], 10));
    due = fmtLocal(addDays(new Date(), n));
    hints.push({ type: "date", label: "In " + n + (n === 1 ? " Tag" : " Tagen") });
    title = title.replace(relM[0], " ");
  }

  // Wiederholung (Todoist-aehnliche Tokens):
  // "täglich" / "wöchentlich" / "monatlich" / "alle 3 wochen" / "jeden montag"
  const REP_DAYS = { sonntag: 0, montag: 1, dienstag: 2, mittwoch: 3, donnerstag: 4, freitag: 5, samstag: 6,
    sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
  let rm;
  // Achtung: (?:en|e)?-Gruppen mit \b dahinter matchen z.B. "monate" nicht;
  // deshalb hier die vollen Wortformen einzeln enumerieren.
  // Wortformen voll staendig enumerieren: (?:e|en|es)? deckt tag/tage/tagen ab;
  // "monate" braucht (?:e|en)?, da \b sonst zwischen t und e nicht greift.
  if ((rm = title.match(/(?:^|\s)(?:alle\s+)?(\d+)\s*(tagg?(?:e|en|es)?|woche(?:n)?|monat(?:e|en)?)\b/i))) {
    const n = parseInt(rm[1], 10);
    const unit = /tag/i.test(rm[2]) ? "daily" : /woche/i.test(rm[2]) ? "weekly" : "monthly";
    repeat = { every: unit, n: Math.max(1, n) };
    title = title.replace(rm[0], " ");
  } else if ((rm = title.match(/\s(?:jeden?|jedes)\s+(sonntag|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i))) {
    repeat = { every: "weekly", n: 1, weekdays: [REP_DAYS[rm[1].toLowerCase()]] };
    title = title.replace(rm[0], " ");
  } else if ((rm = title.match(/\s(jährlich|monatlich|wöchentlich|woechentlich|täglich|taeglich)\b/i))) {
    const k = rm[1].toLowerCase();
    const unit = /jährlich|monatlich/.test(k) ? "monthly" : /wöchentlich|woechentlich/.test(k) ? "weekly" : "daily";
    repeat = { every: unit, n: 1 };
    title = title.replace(rm[0], " ");
  }

  // Priorität: !1 / !2 / *1 / *2 — Clamp auf das Modell 0–2 (Keine/Wichtig/Dringend); !3/*3 → Dringend
  title = title.replace(/\s[!*](\d)\b/g, (m, p) => {
    priority = Math.max(0, Math.min(2, parseInt(p, 10)));
    hints.push({ type: "prio", label: priority === 2 ? "Dringend" : priority === 1 ? "Wichtig" : "Keine" });
    return " ";
  });

  // Projekt: @Name (passender Name im Titel, Groß-/Kleinschreibung egal)
  title = title.replace(/\s@([\wäöüÄÖÜß-]+)\b/g, (m, name) => {
    const l = state.lists.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (l) {
      listId = l.id;
      hints.push({ type: "proj", label: l.name, color: l.color });
    }
    return " ";
  });

  // Label: #Name
  title = title.replace(/\s#([\wäöüÄÖÜß-]+)\b/g, (m, name) => {
    const lb = (state.labels || []).find(x => x.name.toLowerCase() === name.toLowerCase());
    if (lb) {
      if (!window._quickLabels) window._quickLabels = [];
      if (!window._quickLabels.includes(lb.id)) window._quickLabels.push(lb.id);
      hints.push({ type: "label", label: lb.name, color: lb.color });
    }
    return " ";
  });

  // Explizites Datum: „15.12." / „15.12.26" / „15.12.2026" (optional mit am/vom).
  // Bewusst VOR der Uhrzeit-Prüfung: „15.12." (mit Punkt dahinter) ist ein Datum,
  // „15.12" (ohne) bleibt eine Uhrzeit (15:12).
  const edM = title.match(/(?:^|\s)(?:am\s+|vom\s+)?(\d{1,2})\.(\d{1,2})\.(?:'?"?(\d{2,4}))?(?!\d)/);
  if (edM && !due) {
    const day = parseInt(edM[1], 10), mon = parseInt(edM[2], 10);
    let year = edM[3] ? parseInt(edM[3], 10) : null;
    if (year !== null && year < 100) year += 2000; // „26" → 2026
    if (day >= 1 && day <= 31 && mon >= 1 && mon <= 12) {
      if (year === null) {
        // Ohne Jahr → dieses Jahr; liegt das schon zurück → nächstes Jahr (Todoist-Verhalten)
        year = new Date().getFullYear();
        if (fmtLocal(new Date(year, mon - 1, day)) < todayStr()) year++;
      }
      const dObj = new Date(year, mon - 1, day);
      // Echtheits-Check (31.02. → ungültig → Token bleibt im Titel)
      if (dObj.getMonth() === mon - 1 && dObj.getDate() === day) {
        due = fmtLocal(dObj);
        hints.push({ type: "date", label: String(day).padStart(2, "0") + "." + String(mon).padStart(2, "0") + "." + (edM[3] ? year : "") });
        title = title.replace(edM[0], " ");
      }
    }
  }

  // Uhrzeit: „14:30“, „14.30“ oder „um 14:30“ → Datum + Uhrzeit-Tooltip
  // Ungültige Zeiten (z. B. „31.02“ von einem ungültigen Datum) bleiben im Titel stehen.
  const hm = title.match(/\s(?:um\s)?(\d{1,2})[:.](\d{2})\b/);
  let timeStr = null;
  if (hm) {
    const hh = parseInt(hm[1], 10), mm = parseInt(hm[2], 10);
    if (hh < 24 && mm < 60) {
      timeStr = String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
      title = title.replace(hm[0], " ");
    }
  }

  // Datum: heute / morgen / übermorgen / englische + deutsche Wochentage
  // (nur wenn kein explizites/relatives Datum gefunden – Reihenfolge: rel. > explizit > These/Wochentag)
  const dm = title.match(/\s(heute|morgen|übermorgen|today|tomorrow)\b/i);
  const dmNorm = dm && /today/i.test(dm[1]) ? "heute" : dm && /tomorrow/i.test(dm[1]) ? "morgen" : dm && dm[1];
  if (dmNorm && !due) {
    const offset = dmNorm === "heute" ? 0 : dmNorm === "morgen" ? 1 : 2;
    due = fmtLocal(addDays(new Date(), offset));
    hints.push({ type: "date", label: dmNorm[0].toUpperCase() + dmNorm.slice(1) + (timeStr ? " " + timeStr : "") });
    title = title.replace(dm[0], " ");
  } else if (!due) {
    const wKeys = Object.keys(ALL_DAYS).join("|");
    const wm = title.match(new RegExp("\\s(" + wKeys + ")\\b", "i"));
    if (wm) {
      const key = wm[1].toLowerCase();
      const target = ALL_DAYS[key];
      const cur = new Date().getDay(); // JS-Index (So=0 … Sa=6), passend zu ALL_DAYS
      let diff = (target - cur + 7) % 7;
      if (diff === 0) diff = 7; // „freitag“ Freitag = heute → nächsten Freitag
      due = fmtLocal(addDays(new Date(), diff));
      hints.push({ type: "date", label: wm[1][0].toUpperCase() + wm[1].slice(1) + (timeStr ? " " + timeStr : "") });
      title = title.replace(wm[0], " ");
    }
  }
  if (timeStr && due) {
    // Uhrzeit als Tooltip-Anmerkung am Titel speichern
    hints.push({ type: "time", label: "⏰ " + timeStr });
    taskTime = timeStr;
  }

  if (repeat) hints.push({ type: "repeat", label: "↻ " + repeatLabel(repeat) });
  return { title: title.trim().replace(/\s+/g, " "), due, priority, listId, time: taskTime, labels: window._quickLabels || [], repeat, hints };
}

function visibleTasks() {
  let list;
  switch (state.filter) {
    case "open": list = state.tasks.filter(t => !t.done); break;
    case "done": list = state.tasks.filter(t => t.done); break;
    default: list = state.tasks.slice();
  }
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    list = list.filter(t =>
      t.title.toLowerCase().includes(q) || (t.desc || "").toLowerCase().includes(q));
  }
  // Prioritäts- & Label-Filter
  if (state.prioFilter !== "all") list = list.filter(t => t.priority === parseInt(state.prioFilter, 10));
  if (state.labelFilter !== "all") list = list.filter(t => (t.labels || []).includes(state.labelFilter));
  // Sortierung (Kopfzeilen-Klick überschreibt das Toolbar-Dropdown)
  if (state.sortCol) {
    const dir = state.sortDir;
    const val = t => {
      switch (state.sortCol) {
        case "prio": return -t.priority;
        case "due": return t.due || "9999-99";
        case "created": return t.created || 0;
        case "proj": return (state.lists.find(l => l.id === t.listId) || {}).name || "zzz";
        case "title": return t.title.toLowerCase();
        default: return null;
      }
    };
    list.sort((a, b) => {
      const va = val(a), vb = val(b);
      if (va === vb) return (a.order ?? 0) - (b.order ?? 0);
      if (va === null || vb === null) return 0;
      const cmp = (typeof va === "string") ? va.localeCompare(vb) : va - vb;
      return dir * cmp;
    });
  } else if (state.sort === "due") list.sort((a, b) => (a.due || "9999") < (b.due || "9999") ? -1 : (a.due || "9999") > (b.due || "9999") ? 1 : (a.order ?? 0) - (b.order ?? 0));
  else if (state.sort === "priority") list.sort((a, b) => b.priority - a.priority || (a.order ?? 0) - (b.order ?? 0));
  else if (state.sort === "created") list.sort((a, b) => (b.created || 0) - (a.created || 0));
  else list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return list;
}

function render() {
  const listMode = state.mode === "list";
  // Bulk-Aktionsleiste nur im Listen-Modus und wenn etwas markiert ist
  const selCount = selectedTasks().length;
  const bulkBar = $("#bulkBar");
  if (bulkBar) {
    const show = listMode && selCount > 0;
    bulkBar.style.display = show ? "flex" : "none";
    if (show) $("#bulkCount").textContent = selCount + " ausgewählt";
  }
  // Auswahl-Modus: Button-Hervorhebung + Hint
  const selBtn = $("#selectModeBtn");
  if (selBtn) selBtn.classList.toggle("active", !!state.selectMode);
  const hint = $("#selectModeHint");
  const dragHint = $("#dragHint");
  if (hint) hint.style.display = (listMode && state.selectMode) ? "" : "none";
  if (dragHint) dragHint.style.display = (listMode && !state.selectMode) ? "" : "none";
  const boardMode = state.mode === "board";
  $("#listToolbar").style.display = listMode ? "flex" : "none";
  $("#calBar").style.display = (listMode || boardMode) ? "none" : "flex";
  $("#taskList").style.display = listMode ? "block" : "none";
  $("#boardWrap").style.display = boardMode ? "flex" : "none";
  $("#calWrap").style.display = (listMode || boardMode) ? "none" : "flex";
  $("#modeListBtn").classList.toggle("active", listMode);
  $("#modeBoardBtn").classList.toggle("active", boardMode);
  $("#modeCalBtn").classList.toggle("active", state.mode === "calendar");
  renderSidebar();
  setVersion();
  if (listMode) renderListBody();
  else if (boardMode) renderBoard();
  else renderCalendar();
}

// ---------- Bulk-Editing-Helfer (werden von events.js genutzt) ----------
function selectedTaskIds() {
  return Object.keys(state.selection || {}).filter(id => state.selection[id]);
}
function selectedTasks() {
  return state.tasks.filter(t => state.selection && state.selection[t.id]);
}
function clearSelection() {
  state.selection = {};
  state.selectMode = false;
  save(); render();
}

function setVersion() {
  const f = document.querySelector("aside footer");
  // APP_VERSION ist immer zu Dateianfang gesetzt (Zeile 4) – kein veralteter Fallback nötig
  if (f) f.innerHTML = "Prototyp " + window.APP_VERSION + "<br>Daten: " + (window.todoBackend === "sqlite" ? "SQLite (Tauri)" : "localStorage");
}

function renderSidebar() {
  const open = state.tasks.filter(t => !t.done);
  $("#countAll").textContent = open.length || "";
  $("#countInbox").textContent = open.filter(t => !t.listId).length || "";
  $("#countToday").textContent = open.filter(t => t.due === todayStr()).length || "";
  $("#countUpcoming").textContent = open.filter(t => t.due && t.due >= todayStr()).length || ""; // = Geplant-View (Todoist-Modell)
  $("#countOverdue").textContent = open.filter(t => t.due && t.due < todayStr()).length || "";

  // Projekte-Navigation
  const nav = $("#listNav");
  nav.innerHTML = "";
  state.lists.forEach(l => {
    const btn = document.createElement("button");
    btn.className = "nav-btn" + (state.mode === "list" && state.view === l.id ? " active" : "");
    const c = open.filter(t => t.listId === l.id).length;
    // Symbol: immer als Symbol darstellt (Punkt ist das Standard-Symbol)
    const sym = l.symbol || "●";
    const mark = `<span class="proj-symbol" style="color:${l.color || "#64748b"}">${sym}</span>`;
    btn.innerHTML = `${mark}<span class="label-text"></span><span class="count">${c || ""}</span><span class="proj-more" title="Mehr">⋯</span>`;
    btn.children[1].textContent = l.name;
    btn.onclick = () => { state.view = l.id; state.mode = "list"; activeFilterId = null; save(); render(); };
    // ⋯-Menü (Bearbeiten / Löschen) wie beim Edit-Dialog
    const more = btn.querySelector(".proj-more");
    more.addEventListener("pointerdown", e => e.stopPropagation());
    more.onclick = e => { e.stopPropagation(); openProjMenu(more, l.id); };
    // Klick auf die Anzahl = gleiches ⋯-Menü (wie Todoist)
    btn.querySelector(".count").onclick = e => { e.stopPropagation(); openProjMenu(e.target, l.id); };
    nav.appendChild(btn);
  });

  // Gespeicherte Filter (v0.9.8): Klick wendet den Filter an, ✕ löscht ihn
  // (mit Rückgängig-Toast). Der aktive Filter ist hervorgehoben.
  const fn = $("#filterNav");
  if (fn) {
    fn.innerHTML = "";
    (state.filters || []).forEach(f => {
      const btn = document.createElement("button");
      btn.className = "nav-btn" + (activeFilterId === f.id ? " active" : "");
      btn.title = "Filter anwenden: " + f.name;
      btn.innerHTML = `<span class="label-text"></span><span class="filter-del" title="Filter löschen">✕</span>`;
      btn.children[0].textContent = f.name;
      btn.onclick = () => applySavedFilter(f);
      btn.querySelector(".filter-del").addEventListener("pointerdown", e => e.stopPropagation());
      btn.querySelector(".filter-del").onclick = e => { e.stopPropagation(); deleteSavedFilter(f.id); };
      fn.appendChild(btn);
    });
  }

  // active nav (built-ins)
  document.querySelectorAll("[data-view]").forEach(b =>
    b.classList.toggle("active", state.mode === "list" && b.dataset.view === state.view));

  // header (nur im Listen-Modus; Kalender setzt seinen eigenen Titel)
  if (state.mode === "list") {
    const titles = { all: "Alle Aufgaben", today: "Heute fällig", overdue: "Überfällig", inbox: "Inbox", upcoming: "Geplant" };
    const p = state.lists.find(l => l.id === state.view);
    $("#viewTitle").childNodes[0].textContent = p ? p.name : titles[state.view] || "Alle Aufgaben";
  }
}

/* ---------- Gespeicherte Filter (v0.9.8) ----------
   Ein gespeicherter Filter = Momentaufnahme der Filterauswahl:
   { id, name, view, chip, prio, label, sort, search }.
   Anwenden validiert jede Komponente; gelöschte Projekte/Labels fallen auf
   "alle" zurück (mit Toast-Hinweis). Manuelles Ändern der Filter hebt die
   Markierung (activeFilterId) wieder auf. */
function filterSnapshot() {
  return {
    view: state.view,
    chip: state.filter,
    prio: state.prioFilter,
    label: state.labelFilter,
    sort: state.sort,
    search: searchQuery,
  };
}

function addSavedFilter(name) {
  const trimmed = String(name ?? "").trim();
  if (!trimmed) return null;
  const f = Object.assign({ id: uid(), name: trimmed }, filterSnapshot());
  state.filters.push(f);
  activeFilterId = f.id; // die aktuelle Auswahl stammt genau aus diesem Filter
  save(); render();
  return f;
}

function deleteSavedFilter(id) {
  const idx = state.filters.findIndex(f => f.id === id);
  if (idx < 0) return;
  const [f] = state.filters.splice(idx, 1);
  if (activeFilterId === id) activeFilterId = null;
  save(); render();
  showToast(`Filter „${f.name}“ gelöscht`, () => {
    state.filters.splice(idx, 0, f);
    save(); render();
  });
}

function applySavedFilter(f) {
  if (!f) return;
  let note = null;
  // Ansicht: unbekannte/betroffene Projekt-Views fallen auf "all" zurück
  const views = ["all", "today", "overdue", "inbox", "upcoming"];
  let view = f.view;
  if (!views.includes(view) && !(state.lists || []).some(l => l.id === view)) {
    view = "all";
    note = "Gespeichertes Projekt gibt es nicht mehr – zeige alle Aufgaben.";
  }
  state.view = view;
  state.mode = "list";
  // Status-Chip
  state.filter = ["all", "open", "done"].includes(f.chip) ? f.chip : "open";
  // Priorität
  state.prioFilter = ["all", "0", "1", "2"].includes(String(f.prio)) ? String(f.prio) : "all";
  // Label: gelöschte Labels -> "all" (der Rest des Filters bleibt erhalten)
  let label = f.label || "all";
  if (label !== "all" && !(state.labels || []).some(lb => lb.id === label)) {
    label = "all";
    note = note || "Gespeichertes Label gibt es nicht mehr.";
  }
  state.labelFilter = label;
  // Sortierung
  state.sort = ["manual", "due", "priority", "created"].includes(f.sort) ? f.sort : "manual";
  // Suchtext
  searchQuery = typeof f.search === "string" ? f.search : "";
  const si = $("#searchInput");
  if (si) si.value = searchQuery;
  activeFilterId = f.id;
  save(); render();
  if (note) showToast(note);
}


// ---------- Board-Ansicht (Kanban, wie Todoist-Board-Layout) ----------
const BOARD_COLS = [
  { key: "todo", label: "Offen", match: t => !t.done },
  { key: "today", label: "Heute", match: t => !t.done && t.due === todayStr() },
  { key: "overdue", label: "Überfällig", match: t => !t.done && t.due && t.due < todayStr() },
  { key: "done", label: "Erledigt", match: t => t.done },
];

function renderBoard() {
  const wrap = $("#boardWrap");
  wrap.innerHTML = "";
  const tasks = visibleTasks().filter(task => isInView(task));
  BOARD_COLS.forEach(col => {
    const colEl = document.createElement("div");
    colEl.className = "board-col";
    const head = document.createElement("div");
    head.className = "board-col-head";
    head.textContent = col.label;
    const items = tasks.filter(col.match);
    const count = document.createElement("span");
    count.className = "board-count";
    count.textContent = items.length;
    head.appendChild(count);
    colEl.appendChild(head);
    const bodyEl = document.createElement("div");
    bodyEl.className = "board-col-body";
    items.forEach(t => bodyEl.appendChild(boardCard(t)));
    if (!items.length) {
      const e = document.createElement("div");
      e.className = "board-empty";
      e.textContent = "—";
      bodyEl.appendChild(e);
    }
    colEl.appendChild(bodyEl);

    // ＋ Aufgabe hinzufügen (pro Board-Spalte, wie Todoist)
    const addB = document.createElement("button");
    addB.type = "button";
    addB.className = "dem-add board-add";
    addB.textContent = "＋ Aufgabe hinzufügen";
    addB.onclick = () => {
      let dueIso = "";
      if (col.key === "today") dueIso = todayStr();
      else if (col.key === "overdue") dueIso = fmtLocal(addDays(new Date(), -1));
      openNewTaskDialog(dueIso);
    };
    colEl.appendChild(addB);

    colEl.addEventListener("dragover", e => { e.preventDefault(); colEl.classList.add("drag-over"); });
    colEl.addEventListener("dragleave", () => colEl.classList.remove("drag-over"));
    colEl.addEventListener("drop", e => {
      e.preventDefault(); colEl.classList.remove("drag-over");
      const t = state.tasks.find(x => x.id === dragId);
      if (!t) return;
      if (col.key === "done") { if (t.done) t.done = false; else toggleTask(t); return; }
      else if (col.key === "todo") t.done = false;
      else if (col.key === "today") { t.done = false; t.due = todayStr(); }
      else if (col.key === "overdue") { t.done = false; t.due = fmtLocal(addDays(new Date(), -1)); }
      save(); render();
    });
    wrap.appendChild(colEl);
  });
}

function boardCard(task) {
  const el = document.createElement("div");
  el.className = "board-card" + (task.done ? " done" : "");
  el.draggable = true;
  el.title = "Ziehen zum Verschieben · Doppelklick: bearbeiten";
  const title = document.createElement("div");
  title.className = "board-card-title";
  if (task.repeat) {
    const rb = document.createElement("span");
    rb.className = "repeat-badge";
    rb.appendChild(repeatIcon());
    rb.title = "Wiederholt sich: " + repeatLabel(task.repeat);
    title.append(rb, " ");
  }
  const btt = document.createElement("span");
  btt.textContent = task.title;
  title.appendChild(btt);
  el.appendChild(title);
  const meta = document.createElement("div");
  meta.className = "board-card-meta";
  if (task.priority > 0) {
    const p = document.createElement("span");
    p.className = "tag prio-" + task.priority; p.textContent = "⚑";
    meta.appendChild(p);
  }
  if (task.due) {
    const d = document.createElement("span");
    const overdue = !task.done && task.due < todayStr();
    d.className = "tag due" + (overdue ? " overdue" : "") + (task.due === todayStr() ? " today" : "");
    d.textContent = humanDue(task.due, task);
    d.title = overdue ? task.due + " – Klick: auf heute verschieben" : task.due;
    if (overdue && !task.done) {
      d.style.cursor = "pointer";
      d.onclick = e => { e.stopPropagation(); task.due = todayStr(); save(); render(); };
    }
    meta.appendChild(d);
  }
  (task.labels || []).forEach(lid => {
    const lb = state.labels.find(x => x.id === lid);
    if (!lb) return;
    const l = document.createElement("span");
    l.className = "tag label-tag"; l.style.color = lb.color; l.textContent = lb.name;
    meta.appendChild(l);
  });
  const subs = task.subtasks || [];
  if (subs.length) {
    const s = document.createElement("span");
    s.className = "tag";
    s.textContent = subs.filter(x => x.done).length + "/" + subs.length + " ✓";
    meta.appendChild(s);
  }
  if (meta.children.length) el.appendChild(meta);
  el.addEventListener("dragstart", () => { dragId = task.id; el.classList.add("dragging"); });
  el.addEventListener("dragend", () => { dragId = null; el.classList.remove("dragging"); });
  // Klick auf die Karte = Bearbeiten (einheitlich wie im Rest der App)
  el.addEventListener("click", () => openEdit(task.id));
  return el;
}

function renderListBody() {
  // filter chips
  document.querySelectorAll("[data-filter]").forEach(b =>
    b.classList.toggle("active", b.dataset.filter === state.filter));

  // tasks
  const wrap = $("#taskList");
  wrap.innerHTML = "";
  const tasks = visibleTasks().filter(task => isInView(task));

  // Untertitel mit Aufgabenzahl inkl. erledigter, wie bei Todoist
  const sub = $("#viewSub");
  if (sub) {
    if (tasks.length) {
      const nDone = tasks.filter(t => t.done).length;
      sub.textContent = tasks.length + (tasks.length === 1 ? " Aufgabe" : " Aufgaben") +
        (nDone ? " (" + nDone + " erledigt)" : "");
    } else sub.textContent = "";
  }

  const emptyMessages = {
    inbox: "Inbox leer. Schnell erfassen, später planen – Aufgaben ohne Datum oder Projekt landen hier.",
    upcoming: "Nichts geplant. Gib einer Aufgabe ein Datum (z. B. „morgen“), um sie hier zu sehen.",
    today: "Heute ist nichts fällig. 🎉",
    overdue: "Keine überfälligen Aufgaben. ✨"
  };
  if (!tasks.length) {
    wrap.innerHTML = `<div class="empty">${emptyMessages[state.view] || "Nichts zu sehen."}</div>`;
  }

  // Überfällig-View: „Alle auf heute“-Button einblenden
  const reschBtn = $("#rescheduleAllBtn");
  if (reschBtn) {
    const overdueCount = state.tasks.filter(t => !t.done && t.due && t.due < todayStr()).length;
    reschBtn.style.display = (state.view === "overdue" && overdueCount) ? "" : "none";
  }

  // Geplant: normales Listen-Layout wie Alle Aufgaben / Heute fällig / Inbox

  // Todoist-Verhalten: offene Aufgaben oben, erledigte in einklappbarem Bereich unten
  const openT = tasks.filter(t => !t.done);
  const doneT = tasks.filter(t => t.done);
  // Überschriften-Zeile über der Liste (sortierbar + resizebare Spalten)
  if (tasks.length) {
    const head = document.createElement("div");
    head.className = "list-head";
    const lhTitle = document.createElement("span");
    lhTitle.className = "lh-title";
    lhTitle.textContent = "Aufgabe";
    const meta = document.createElement("div");
    meta.className = "task-meta";
    const cols = [
      { key: "desc", cls: "tslot-desc", label: "Beschreibung", sortable: false },
      { key: "prio", cls: "tslot-prio", label: "Prio" },
      { key: "due", cls: "tslot-due", label: "Fällig" },
      { key: "proj", cls: "tslot-proj", label: "Projekt" },
      { key: "labels", cls: "tslot-labels", label: "Labels" }
    ];
    cols.forEach(c => {
      const slot = document.createElement("span");
      slot.className = "tslot " + c.cls + (c.sortable === false ? "" : " lh-sort");
      slot.dataset.col = c.key;
      slot.title = c.sortable === false ? "Rand ziehen zum Breiten anpassen" : "Klicken zum Sortieren · Rand ziehen zum Breiten anpassen";
      if (state.colWidths[c.key]) slot.style.width = state.colWidths[c.key] + "px";
      const txt = document.createElement("span");
      txt.className = "lh-txt";
      txt.textContent = c.label;
      slot.appendChild(txt);
      if (c.sortable !== false) {
        const ind = document.createElement("span");
        ind.className = "lh-ind";
        if (state.sortCol === c.key) {
          ind.textContent = state.sortDir === 1 ? "↑" : "↓";
          ind.classList.add("on");
          slot.classList.add("sorted");
        }
        slot.appendChild(ind);
        slot.addEventListener("click", e => {
          e.stopPropagation();
          if (state.sortCol === c.key) {
            if (state.sortDir === 1) state.sortDir = -1;
            else { state.sortCol = null; state.sortDir = 1; } // 2. Klick: Sortierung aus
          } else { state.sortCol = c.key; state.sortDir = 1; }
          save(); render();
        });
      }
      // Resize-Griff an der LINKEN Kante jeder Spalte (siehe addSlotGrip)
      addSlotGrip(slot, c.key);
      meta.appendChild(slot);
    });
    head.append(lhTitle, meta);
    wrap.appendChild(head);
  }
  openT.forEach(task => wrap.appendChild(taskEl(task)));
  if (doneT.length && state.filter !== "open") {
    const sep = document.createElement("div");
    sep.className = "done-sep";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "done-toggle";
    btn.innerHTML = "<span>✓ Erledigt (" + doneT.length + ")</span>" +
      '<span class="dt-chev' + (state.doneOpen ? " open" : "") + '">▾</span>';
    btn.onclick = () => { state.doneOpen = !state.doneOpen; save(); render(); };
    sep.appendChild(btn);
    wrap.appendChild(sep);
    if (state.doneOpen) doneT.forEach(task => wrap.appendChild(taskEl(task)));
  }
}

// ---------- Demnächst-Spalte pro Tag (Todoist-Optik: Karten statt Zeilen) ----------
function demColumn(iso, tasks, isOverdue) {
  const today = todayStr();
  const col = document.createElement("div");
  col.className = "dem-col" + (isOverdue ? " overdue-col" : "");

  const head = document.createElement("div");
  head.className = "dem-head";
  const d = parseISO(iso);
  const label = document.createElement("span");
  label.className = "dem-head-label";
  const dayName = DAY_NAMES[(d.getDay() + 6) % 7];
  if (iso === today) {
    label.innerHTML = "";
    label.textContent = dayName + " " + d.getDate() + ". " + MONTH_SHORT[d.getMonth()] + " · Heute";
  } else if (iso < today) {
    label.textContent = "Überfällig";
  } else {
    label.textContent = dayName + " " + d.getDate() + ". " + MONTH_SHORT[d.getMonth()];
  }
  const count = document.createElement("span");
  count.className = "dem-count";
  count.textContent = tasks.length;
  head.append(label, count);
  col.appendChild(head);

  const body = document.createElement("div");
  body.className = "dem-body";
  tasks.forEach(t => body.appendChild(demCard(t)));

  // ＋ Aufgabe hinzufügen (pro Spalte, wie Todoist)
  const add = document.createElement("button");
  add.type = "button";
  add.className = "dem-add";
  add.textContent = "＋ Aufgabe hinzufügen";
  add.onclick = () => openNewTaskDialog(iso);
  col.append(body, add);

  // Drop auf die Spalte => Datum der Aufgabe auf diesen Tag setzen
  col.addEventListener("dragover", e => { e.preventDefault(); col.classList.add("drag-over"); });
  col.addEventListener("dragleave", () => col.classList.remove("drag-over"));
  col.addEventListener("drop", e => {
    e.preventDefault(); col.classList.remove("drag-over");
    const t = state.tasks.find(x => x.id === dragId);
    if (t && dragId) { t.due = iso; save(); render(); }
  });
  return col;
}

function demCard(task) {
  const today = todayStr();
  const overdue = !task.done && task.due < today;
  const el = document.createElement("div");
  el.className = "dem-card" + (task.done ? " done" : "") + (overdue ? " overdue" : "") +
    (task.priority === 2 ? " p2" : "");
  el.draggable = true;

  const top = document.createElement("div");
  top.className = "dem-top";
  const check = document.createElement("button");
  check.type = "button";
  check.className = "dem-check";
  check.title = task.done ? "Wieder öffnen" : "Erledigt";
  check.onclick = e => { e.stopPropagation(); toggleTask(task); };
  const title = document.createElement("div");
  title.className = "dem-title";
  if (task.repeat) {
    const rb = document.createElement("span");
    rb.className = "repeat-badge";
    rb.appendChild(repeatIcon());
    rb.title = "Wiederholt sich: " + repeatLabel(task.repeat);
    title.append(rb, " ");
  }
  const tt = document.createElement("span");
  tt.className = "dem-title-text";
  tt.textContent = task.title;
  title.append(tt);
  top.append(check, title);
  el.appendChild(top);

  // Meta-Zeile(n) wie Todoist: Datum (rot wenn überfällig) · Projekt (#farbig) · Label (#farbig)
  const meta = document.createElement("div");
  meta.className = "dem-meta";
  if (task.due) {
    const m = document.createElement("span");
    m.className = "dem-meta-item" + (overdue ? " overdue" : "");
    m.textContent = "◷ " + humanDue(task.due, task);
    m.title = task.due;
    meta.appendChild(m);
  }
  const ln = state.lists.find(l => l.id === task.listId);
  if (ln) {
    const m = document.createElement("span");
    m.className = "dem-meta-item";
    m.style.color = ln.color || "#64748b";
    m.textContent = "⌕ " + ln.name;
    meta.appendChild(m);
  }
  (task.labels || []).forEach(lid => {
    const lb = state.labels.find(x => x.id === lid);
    if (!lb) return;
    const m = document.createElement("span");
    m.className = "dem-meta-item";
    m.style.color = lb.color;
    m.textContent = "# " + lb.name;
    meta.appendChild(m);
  });
  const subs = task.subtasks || [];
  if (subs.length) {
    const m = document.createElement("span");
    m.className = "dem-meta-item";
    m.textContent = "☑ " + subs.filter(s => s.done).length + "/" + subs.length;
    meta.appendChild(m);
  }
  if (meta.children.length) el.appendChild(meta);

  // Klick auf Karte = bearbeiten (wie Todoist-Task-Details); Doppelklick auch
  el.addEventListener("click", () => openEdit(task.id));
  el.addEventListener("dblclick", e => e.stopPropagation());
  el.addEventListener("dragstart", () => { dragId = task.id; el.classList.add("dragging"); });
  el.addEventListener("dragend", () => { dragId = null; el.classList.remove("dragging"); });
  return el;
}

// ---------- Kalender ----------
function renderCalendar() {
  const anchor = parseISO(state.calAnchor);

  // Titel
  let title;
  if (state.calView === "agenda") {
    title = "Agenda";
  } else if (state.calView === "week") {
    const start = startOfWeek(anchor);
    const end = addDays(start, 6);
    title = start.getDate() + ". " + MONTH_SHORT[start.getMonth()] + " – " +
            end.getDate() + ". " + MONTH_SHORT[end.getMonth()] + " " + end.getFullYear();
  } else {
    title = MONTH_NAMES[anchor.getMonth()] + " " + anchor.getFullYear();
  }
  $("#viewTitle").childNodes[0].textContent = title;
  const sub = $("#viewSub");
  if (sub) sub.textContent = "";
  $("#calWeekBtn").classList.toggle("active", state.calView === "week");
  $("#calMonthBtn").classList.toggle("active", state.calView === "month");
  $("#calAgendaBtn").classList.toggle("active", state.calView === "agenda");

  const wrap = $("#calWrap");
  wrap.innerHTML = "";
  const main = document.createElement("div");
  main.className = "cal-main";
  const undated = calTasks().filter(t => !t.due);
  let viewEl;
  if (state.calView === "week") viewEl = buildWeekView();
  else if (state.calView === "month") viewEl = buildMonthView();
  else viewEl = buildAgendaView();
  // "Ohne Datum"-Spalte (gleiche Optik & Verhalten wie übrige Spalten), ganz rechts
  if (state.noDateOpen && state.calView !== "month") {
    viewEl.appendChild(buildNoDateColumn(undated));
  }
  main.appendChild(viewEl);
  wrap.appendChild(main);

  const noDateBtn = $("#noDateBtn");
  noDateBtn.textContent = "Ohne Datum" + (undated.length ? " (" + undated.length + ")" : "");
  noDateBtn.classList.toggle("active", !!state.noDateOpen);
}

// "Ohne Datum" als normale Spalte: Karten, Drag & Drop (Datum entfernen), + Aufgabe
function buildNoDateColumn(undated) {
  const col = document.createElement("div");
  col.className = "cal-col nodate-col";

  const head = document.createElement("div");
  head.className = "dem-head";
  const labelEl = document.createElement("span");
  labelEl.className = "dem-head-label";
  labelEl.textContent = "Ohne Datum";
  const count = document.createElement("span");
  count.className = "dem-count";
  count.textContent = undated.length;
  head.append(labelEl, count);
  col.appendChild(head);

  const body = document.createElement("div");
  body.className = "dem-body";
  if (undated.length) {
    undated.forEach(t => body.appendChild(demCard(t)));
  } else {
    const hint = document.createElement("div");
    hint.className = "hint";
    hint.textContent = "Keine Aufgaben ohne Datum.";
    body.appendChild(hint);
  }
  col.appendChild(body);
  const addNd = document.createElement("button");
  addNd.type = "button";
  addNd.className = "dem-add";
  addNd.textContent = "＋ Aufgabe hinzufügen";
  addNd.onclick = () => openNewTaskDialog("");
  col.appendChild(addNd);

  // Drop => Datum entfernen
  col.addEventListener("dragover", e => { e.preventDefault(); col.classList.add("drag-over"); });
  col.addEventListener("dragleave", () => col.classList.remove("drag-over"));
  col.addEventListener("drop", e => {
    e.preventDefault(); col.classList.remove("drag-over");
    const t = state.tasks.find(x => x.id === dragId);
    if (t && dragId) { t.due = null; save(); render(); }
  });
  return col;
}

// Aufgaben für den Kalender (Suche wirkt auch hier; erledigte bleiben sichtbar).
// Hinweis (Entscheidung v0.9.7): Prio-/Label-Filter wirken bewusst NICHT im Kalender –
// der Kalender ist die datumsbezogene Gesamtansicht, Filter bleiben listenbezogen.
function calTasks() {
  let list = state.tasks;
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    list = list.filter(t =>
      t.title.toLowerCase().includes(q) || (t.desc || "").toLowerCase().includes(q));
  }
  return list;
}

function calChip(task) {
  const el = document.createElement("div");
  const overdue = !task.done && task.due && task.due < todayStr();
  el.className = "cal-chip c-p" + task.priority +
    (task.done ? " done" : "") + (overdue ? " overdue" : "");
  el.draggable = true;

  // Kreis-Checkbox wie in Todoist (Klick toggelt, ohne Drag auszulösen)
  const check = document.createElement("span");
  check.className = "chip-check";
  check.addEventListener("click", e => { e.stopPropagation(); toggleTask(task); });
  const title = document.createElement("span");
  title.className = "chip-title";
  if (task.repeat) {
    const rb = document.createElement("span");
    rb.className = "repeat-badge";
    rb.appendChild(repeatIcon());
    rb.title = "Wiederholt sich: " + repeatLabel(task.repeat);
    title.append(rb, " ");
  }
  const ct = document.createElement("span");
  ct.textContent = task.title;
  title.appendChild(ct);
  el.append(check, title);

  // Klick auf den Chip = Bearbeiten (einheitlich wie im Rest der App)
  el.addEventListener("click", () => openEdit(task.id));

  const ln = state.lists.find(l => l.id === task.listId);
  if (ln) {
    const dot = document.createElement("span");
    dot.className = "chip-proj-dot";
    dot.style.background = ln.color || "#64748b";
    el.appendChild(dot);
  }
  el.title = [ln ? ln.name : "",
    task.priority === 2 ? "Dringend" : task.priority === 1 ? "Wichtig" : ""]
    .filter(Boolean).join(" · ") || task.title;
  el.addEventListener("dragstart", () => { dragId = task.id; el.classList.add("dragging"); });
  el.addEventListener("dragend", () => { dragId = null; el.classList.remove("dragging"); });
  return el;
}

function buildWeekView() {
  // Spalten-Layout wie Demnächst-Ansicht: pro Tag eine Spalte
  const wrap = document.createElement("div");
  wrap.className = "cal-cols";
  const anchor = parseISO(state.calAnchor);
  const start = startOfWeek(anchor);
  const tasks = calTasks();
  const today = todayStr();

  // Gruppen bilden
  const groups = {};
  tasks.forEach(t => {
    if (t.due) {
      const iso = t.due;
      const day = parseISO(iso);
      if (day >= start && day <= addDays(start, 6)) {
        (groups[iso] = groups[iso] || []).push(t);
      }
    }
  });

  // Überfällig-Spalte zuerst (falls vorhanden)
  const overdue = tasks.filter(t => !t.done && t.due && t.due < today);
  if (overdue.length) {
    wrap.appendChild(calColumn("Überfällig", overdue, true, false, todayStr()));
  }

  // Danach Wochentage
  for (let i = 0; i < 7; i++) {
    const day = addDays(start, i);
    const iso = fmtLocal(day);
    const items = groups[iso] || [];
    const label = DAY_NAMES[(day.getDay() + 6) % 7] + " " + day.getDate() + ". " + MONTH_SHORT[day.getMonth()];
    wrap.appendChild(calColumn(label, items, false, iso === today, iso));
  }

  return wrap;
}

function calColumn(label, tasks, isOverdue, isToday, iso) {
  const col = document.createElement("div");
  col.className = "cal-col" + (isOverdue ? " overdue-col" : "") + (isToday ? " today-col" : "");

  const head = document.createElement("div");
  head.className = "dem-head";
  const labelEl = document.createElement("span");
  labelEl.className = "dem-head-label";
  labelEl.textContent = label;
  const count = document.createElement("span");
  count.className = "dem-count";
  count.textContent = tasks.length;
  head.append(labelEl, count);
  col.appendChild(head);

  const body = document.createElement("div");
  body.className = "dem-body";
  // Offene Aufgaben oben, erledigte unten in einklappbarem Bereich (wie Listenansicht)
  const openT = tasks.filter(t => !t.done);
  const doneT = tasks.filter(t => t.done);
  openT.forEach(t => body.appendChild(demCard(t)));
  if (doneT.length) {
    const sep = document.createElement("div");
    sep.className = "done-sep cal-done-sep";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "done-toggle";
    const open = !state.doneCols || state.doneCols[iso] !== false; // Kalender-Spalten: standard ausgeklappt
    btn.innerHTML = "<span>✓ Erledigt (" + doneT.length + ")</span>" +
      '<span class="dt-chev' + (open ? " open" : "") + '">▾</span>';
    btn.onclick = () => {
      state.doneCols = state.doneCols || {};
      state.doneCols[iso] = !open; // Toggle relativ zum aktuell gerenderten Zustand (sonst 2 Klicks nötig)
      save(); render();
    };
    sep.appendChild(btn);
    body.appendChild(sep);
    if (open) doneT.forEach(t => body.appendChild(demCard(t)));
  }
  col.appendChild(body);

  // ＋ Aufgabe hinzufügen
  const add = document.createElement("button");
  add.type = "button";
  add.className = "dem-add";
  add.textContent = "＋ Aufgabe hinzufügen";
  add.onclick = () => openNewTaskDialog(iso || (isToday ? todayStr() : ""));
  col.appendChild(add);

  // Drop auf die Spalte => Datum der Aufgabe auf diesen Tag setzen
  col.addEventListener("dragover", e => { e.preventDefault(); col.classList.add("drag-over"); });
  col.addEventListener("dragleave", () => col.classList.remove("drag-over"));
  col.addEventListener("drop", e => {
    e.preventDefault(); col.classList.remove("drag-over");
    const t = state.tasks.find(x => x.id === dragId);
    if (t && dragId && iso) { t.due = iso; save(); render(); }
  });

  return col;
}

function buildMonthView() {
  const anchor = parseISO(state.calAnchor);
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const start = startOfWeek(first);
  const today = todayStr();

  const grid = document.createElement("div");
  grid.className = "month-grid";
  DAY_NAMES.forEach(n => {
    const h = document.createElement("div");
    h.className = "month-head-cell";
    h.textContent = n;
    grid.appendChild(h);
  });

  for (let i = 0; i < 42; i++) {
    const day = addDays(start, i);
    const iso = fmtLocal(day);
    const cell = document.createElement("div");
    cell.className = "month-cell" +
      (day.getMonth() !== anchor.getMonth() ? " other" : "") +
      (iso === today ? " today" : "");

    const numRow = document.createElement("div");
    numRow.className = "mnum-row";
    const num = document.createElement("div");
    num.className = "mnum";
    num.textContent = day.getDate();
    numRow.append(num);
    cell.appendChild(numRow);

    const dayTasks = calTasks().filter(t => t.due === iso);
    dayTasks.slice(0, 3).forEach(t => {
      const ch = document.createElement("div");
      ch.className = "mchip" + (t.done ? " done" : "") +
        (t.priority === 2 ? " p2" : t.priority === 1 ? " p1" : "");
      ch.textContent = t.title;
      ch.draggable = true;
      ch.addEventListener("dragstart", () => { dragId = t.id; ch.classList.add("dragging"); });
      ch.addEventListener("dragend", () => { dragId = null; ch.classList.remove("dragging"); });
      const ln = state.lists.find(l => l.id === t.listId);
      if (ln) ch.style.borderLeftColor = ln.color || "#64748b";
      ch.title = (ln ? ln.name + " · " : "") +
        "Klick: bearbeiten";
      // Klick auf den Monats-Chip = Bearbeiten (einheitlich wie im Rest der App)
      ch.addEventListener("click", e => {
        e.stopPropagation();
        openEdit(t.id);
      });
      cell.appendChild(ch);
    });
    if (dayTasks.length > 3) {
      const m = document.createElement("div");
      m.className = "more";
      m.textContent = "+" + (dayTasks.length - 3) + " weitere";
      cell.appendChild(m);
    }

    // Klick auf Tag → Wechsel in die Wochenansicht dieser Woche
    cell.onclick = () => { state.calView = "week"; state.calAnchor = iso; save(); render(); };
    // Drop → Fälligkeit verschieben
    cell.addEventListener("dragover", e => { e.preventDefault(); cell.classList.add("drag-over"); });
    cell.addEventListener("dragleave", () => cell.classList.remove("drag-over"));
    cell.addEventListener("drop", e => {
      e.preventDefault(); cell.classList.remove("drag-over");
      const t = state.tasks.find(x => x.id === dragId);
      if (t && dragId) { t.due = iso; save(); render(); }
    });

    grid.appendChild(cell);
  }
  return grid;
}

function shiftCal(dir) {
  const d = parseISO(state.calAnchor);
  if (state.calView === "week") {
    d.setDate(d.getDate() + dir * 7);
  } else {
    d.setDate(1);
    d.setMonth(d.getMonth() + dir);
  }
  state.calAnchor = fmtLocal(d);
  save(); render();
}

// ---------- Agenda (Todoist-artig: alles Tageweise aufgelistet) ----------
function buildAgendaView() {
  // Spalten-Layout wie Demnächst-Ansicht
  const wrap = document.createElement("div");
  wrap.className = "cal-cols";
  const t = todayStr();

  const groups = {};
  calTasks().filter(x => x.due).forEach(x => {
    (groups[x.due] = groups[x.due] || []).push(x);
  });
  const keys = Object.keys(groups).sort();

  keys.forEach(iso => {
    const d = parseISO(iso);
    const dayName = DAY_NAMES[(d.getDay() + 6) % 7];
    let label;
    if (iso === t) label = dayName + " " + d.getDate() + ". " + MONTH_SHORT[d.getMonth()] + " · Heute";
    else if (iso < t) label = "Überfällig";
    else label = dayName + " " + d.getDate() + ". " + MONTH_SHORT[d.getMonth()];
    wrap.appendChild(calColumn(label, groups[iso], iso < t, iso === t, iso));
  });

  if (!keys.length) wrap.innerHTML = '<div class="empty">Keine Aufgaben mit Fälligkeitsdatum.</div>';
  return wrap;
}

// ===== Resize-Griffe (nur Kopfzeile) =====
// Die Meta-Spalten sind RECHTS verankert (.task-meta sitzt rechts neben dem flexiblen
// Titel). Wird eine Spalte breiter, bleibt deren rechte Kante stehen und die linke wandert
// nach links. Damit der Trennstrich der Maus folgt, sitzt der Griff deshalb an der LINKEN
// Kante der Spalte: nach links ziehen = breiter, nach rechts ziehen = schmaeler.
function addSlotGrip(slot, key) {
  const grip = document.createElement("span");
  grip.className = "col-resize";
  grip.title = "Kante ziehen: Spaltenbreite anpassen";
  grip.addEventListener("pointerdown", e => {
    if (e.button !== undefined && e.button !== 0) return;
    startColResize(e, key, slot, grip);
  });
  // Klick auf den Griff darf nie die Sortierung der Spalte ausloesen
  grip.addEventListener("click", e => e.stopPropagation());
  slot.appendChild(grip);
}

function taskEl(task) {
  const selMode = !!state.selectMode;
  const el = document.createElement("div");
  el.className = "task" + (task.done ? " done" : "") +
    (task.priority === 2 ? " p2" : task.priority === 1 ? " p1" : "") +
    (state.selection[task.id] ? " selected" : "") +
    (selMode ? " select-mode" : "");
  el.draggable = true;
  el.dataset.id = task.id;

  const check = document.createElement("button");
  check.className = "check"; check.title = task.done ? "Wieder öffnen" : "Erledigt";
  check.onclick = e => { e.stopPropagation(); toggleTask(task); };
  // (Der Klick-Handler lives ganz unten bei taskEl-Ende – hier keinen zweiten
  // hinzufügen: zwei Handler hätten die Auswahl im selben Klick doppelt getoggelt)

  // Body: Titel + Beschreibung (je eine Zeile, mit Ellipsis abgeschnitten)
  const body = document.createElement("div");
  body.className = "task-body";
  const title = document.createElement("div");
  title.className = "task-title"; title.textContent = task.title; title.title = task.title;
  if (task.repeat) {
    const rb = document.createElement("span");
    rb.className = "repeat-badge";
    rb.appendChild(repeatIcon());
    rb.title = "Wiederholt sich: " + repeatLabel(task.repeat);
    title.prepend(rb, " ");
  }
  body.appendChild(title);
  // Unteraufgaben-Zähler (kleine Zeile unter dem Titel, wie Todoist)
  const subs = task.subtasks || [];
  if (subs.length) {
    const doneSubs = subs.filter(s => s.done).length;
    const st = document.createElement("div");
    st.className = "subtask-counter";
    st.textContent = doneSubs + "/" + subs.length + " Unteraufgaben";
    if (doneSubs === subs.length) st.classList.add("all-done");
    body.appendChild(st);
  }

  // Meta-Spalten: feste Positionen (Prio | Datum | Projekt | Labels),
  // leere Slots bleiben stehen => Spalten über alle Zeilen hinweg ausgerichtet
  const meta = document.createElement("div");
  meta.className = "task-meta";

  const colW = state.colWidths || {};

  // Beschreibungs-Spalte (eigene Spalte statt Zeile unter dem Titel)
  const descSlot = document.createElement("span");
  descSlot.className = "tslot tslot-desc";
  if (colW.desc) descSlot.style.width = colW.desc + "px";
  if (task.desc) {
    const d = document.createElement("span");
    d.className = "task-desc"; d.textContent = task.desc; d.title = task.desc;
    descSlot.appendChild(d);
  }

  const prioSlot = document.createElement("span");
  prioSlot.className = "tslot tslot-prio";
  if (colW.prio) prioSlot.style.width = colW.prio + "px";
  if (task.priority > 0) {
    const p = document.createElement("span");
    p.className = "tag prio-" + task.priority;
    p.title = task.priority === 2 ? "Dringend" : "Wichtig";
    p.textContent = "⚑";
    prioSlot.appendChild(p);
  }

  const dueSlot = document.createElement("span");
  dueSlot.className = "tslot tslot-due";
  if (colW.due) dueSlot.style.width = colW.due + "px";
  if (task.due) {
    const d = document.createElement("span");
    const overdue = !task.done && task.due < todayStr();
    const isToday = task.due === todayStr();
    d.className = "tag due" + (overdue ? " overdue" : "") + (!task.done && isToday ? " today" : "");
    d.textContent = humanDue(task.due, task);
    d.title = task.due;
    if (overdue && !task.done) {
      d.title = task.due + " – Klick: auf heute verschieben";
      d.style.cursor = "pointer";
      d.onclick = e => { e.stopPropagation(); task.due = todayStr(); save(); render(); };
    }
    dueSlot.appendChild(d);
  }

  const projSlot = document.createElement("span");
  projSlot.className = "tslot tslot-proj";
  if (colW.proj) projSlot.style.width = colW.proj + "px";
  const listName = state.lists.find(l => l.id === task.listId);
  if (listName) {
    const l = document.createElement("span");
    l.className = "tag proj-tag";
    const dot = document.createElement("span");
    dot.className = "pdot"; dot.style.background = listName.color || "#64748b";
    const nm = document.createElement("span");
    nm.className = "proj-name"; nm.textContent = listName.name; nm.title = listName.name;
    l.append(dot, nm);
    projSlot.appendChild(l);
  }

  const labelSlot = document.createElement("span");
  labelSlot.className = "tslot tslot-labels";
  if (colW.labels) labelSlot.style.width = colW.labels + "px";
  const labelNames = [];
  (task.labels || []).forEach(lid => {
    const lb = state.labels.find(x => x.id === lid);
    if (lb) labelNames.push(lb);
  });
  if (labelNames.length) {
    labelNames.forEach(lb => {
      const l = document.createElement("span");
      l.className = "tag label-tag";
      l.style.color = lb.color;
      l.textContent = lb.name;
      l.title = lb.name;
      labelSlot.appendChild(l);
    });
  }

  meta.append(descSlot, prioSlot, dueSlot, projSlot, labelSlot);

  const actions = document.createElement("div");
  actions.className = "task-actions";
  const menuBtn = document.createElement("button");
  menuBtn.textContent = "⋯"; menuBtn.title = "Mehr";
  menuBtn.addEventListener("pointerdown", e => e.stopPropagation());
  menuBtn.onclick = e => { e.stopPropagation(); openProjMenu(menuBtn, task.id, "task"); };
  actions.append(menuBtn);

  el.append(check, body, meta, actions);

  // Rechtsklick auf die Task-Zeile => gleiches ⋯-Menü
  el.addEventListener("contextmenu", e => { e.preventDefault(); openProjMenu(el, task.id, "task"); });

  // drag & drop
  el.addEventListener("dragstart", e => { dragId = task.id; el.classList.add("dragging"); });
  el.addEventListener("dragend", () => { dragId = null; el.classList.remove("dragging");
    document.querySelectorAll(".drag-over").forEach(x => x.classList.remove("drag-over")); });
  el.addEventListener("dragover", e => { e.preventDefault(); el.classList.add("drag-over"); });
  el.addEventListener("dragleave", () => el.classList.remove("drag-over"));
  el.addEventListener("drop", e => {
    e.preventDefault();
    el.classList.remove("drag-over");
    if (!dragId || dragId === task.id) return;
    const all = state.tasks.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const moved = all.find(t => t.id === dragId);
    const target = all.find(t => t.id === task.id);
    all.splice(all.indexOf(moved), 1);
    all.splice(all.indexOf(target), 0, moved);
    all.forEach((t, i) => t.order = i);
    save(); render();
  });

  // Klick auf die Karte – EINZIGE Klick-Handler:
  //  · Auswahl-Modus an  -> Klick wählt ab/ab
  //  · Strg/Cmd/Shift-Klick -> auswählen (ohne Dialog)
  //  · sonst -> Bearbeiten-Dialog öffnen
  el.addEventListener("click", e => {
    if (state.selectMode || e.ctrlKey || e.metaKey || e.shiftKey) {
      e.preventDefault();
      state.selection[task.id] = !state.selection[task.id];
      save(); render();
    } else {
      openEdit(task.id);
    }
  });
  return el;
}

// ---------- Test-/Debug-Haken ----------
// Wird von tests/headless.html benutzt (die Seiten-CSP erlaubt kein eval, und
// const/let-Globals sind keine Window-Properties). Produktions-Logik hängt
// nicht an diesem Objekt.
window.__todo = {
  get state() { return state; },
  advance: () => advanceRecurringTasks(state, save),
  // Gespeicherte Filter (v0.9.8): Test-/Debug-Zugriff ohne eval (CSP)
  filters: {
    list: () => state.filters || [],
    add: addSavedFilter,
    apply: applySavedFilter,
    del: deleteSavedFilter,
    active: () => activeFilterId,
    snapshot: filterSnapshot,
  },
};
