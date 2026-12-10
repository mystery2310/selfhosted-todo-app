/* ============================================================
   shared.js – Gemeinsame Kernlogik (Single Source of Truth)
   für den Desktop- (app.js/events.js) und den Mobile-Prototyp
   (mobile.js).

   Wird als klassisches <script> VOR app.js bzw. mobile.js
   geladen (keine ES-Module → funktioniert per file:// ebenso
   wie auf GitHub Pages).

   WICHTIG: Die hier definierten Globals dürfen in app.js /
   mobile.js NICHT erneut definiert werden (Redeclaration-Fehler).
   ============================================================ */

// ---------- IDs & Datum (lokal, kein UTC-Versatz) ----------
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

function fmtLocal(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function todayStr() { return fmtLocal(new Date()); }
function parseISO(s) { const p = s.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function startOfWeek(d) { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }

const FULL_DAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const DAY_NAMES = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const MONTH_NAMES = ["Januar", "Februar", "März", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Dezember"];
const MONTH_SHORT = ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni",
  "Juli", "Aug.", "Sep.", "Okt.", "Nov.", "Dez."];

// ---------- Wiederholung (Repeat) ----------
// Kanonische Form: { every: "daily"|"weekly"|"monthly", n: 1, weekdays?: [0..6] } (0 = Sonntag).
// Abwärtskompatibel werden auch Strings ("daily"…) und die Alt-Form ({ n }) akzeptiert.
function normalizeRepeat(rep) {
  if (typeof rep === "string") return { every: rep, n: 1 };
  return rep.every ? rep : { every: "daily", n: rep.n || 1 };
}

const REPEAT_PLURAL = { daily: "Tage", weekly: "Wochen", monthly: "Monate" };

// Menschenlesbares Repeat-Label; akzeptiert alle drei Formen (via normalizeRepeat).
function repeatLabel(rep) {
  if (!rep) return "";
  const r = normalizeRepeat(rep);
  const base = { daily: "Täglich", weekly: "Wöchentlich", monthly: "Monatlich" }[r.every];
  if (!base) return ""; // unbekanntes "every" → leer statt "undefined"
  const n = Math.max(1, r.n || 1);
  let s = n <= 1 ? base : "Alle " + n + " " + REPEAT_PLURAL[r.every];
  if (r.every === "weekly" && r.weekdays && r.weekdays.length) {
    s += " – " + r.weekdays.slice().sort((a, b) => a - b).map(d => FULL_DAYS[d].slice(0, 2) + ".").join(", ");
  }
  return s;
}

// Nächstes Fälligkeitsdatum einer wiederkehrenden Aufgabe
// (monats-Overflow-aware: 31.1. + 1 Monat → 28./29.2.).
function nextDueDate(oldDueIso, rep) {
  if (!rep) return null;
  const r = normalizeRepeat(rep);
  const base = parseISO(oldDueIso || todayStr());
  const n = Math.max(1, r.n || 1);
  let d;
  if (r.every === "daily") d = addDays(base, n);
  else if (r.every === "weekly") {
    d = addDays(base, 7 * n);
    if (r.weekdays && r.weekdays.length) {
      let tries = 0; // naechster passender Wochentag, streng nach dem alten Datum
      // weekdays enthaelt JS-Indizes wie getDay() (So=0, Mo=1, …)
      while (!r.weekdays.includes(d.getDay()) && tries < 40) { d = addDays(d, 1); tries++; }
    }
  } else {
    // monatlich: gleicher Tag im n-ten Monat (31.1. + 1 Monat => letzter Feb-Tag o.ae.)
    d = new Date(base.getFullYear(), base.getMonth() + n, base.getDate());
    if (d.getDate() !== base.getDate()) d = new Date(base.getFullYear(), base.getMonth() + n + 1, 0);
  }
  return fmtLocal(d);
}

// Einmalig beim App-Start/Laden: überfällige Wiederholer "nachziehen" (wie Todoist):
// auf das nächste Datum klettern, bis heute/zukunft erreicht ist (Guard: 366).
// Mutiert `state` direkt; speichert über `save`, wenn sich etwas geändert hat.
function advanceRecurringTasks(state, save) {
  const today = todayStr();
  let changed = false;
  state.tasks.forEach(t => {
    if (!t.repeat || !t.due || t.done || t.due >= today) return;
    let cur = t.due;
    let guard = 0;
    while (cur < today && guard++ < 366) {
      const nd = nextDueDate(cur, t.repeat);
      if (!nd) break;
      cur = nd; // Nächstes Datum immer übernehmen – auch wenn es schon heute/zukunft ist
    }
    if (cur !== t.due) { t.due = cur; changed = true; }
  });
  if (changed) save();
}

// ---------- Erinnerungen (v0.9.8) ----------
// Datenmodell pro Aufgabe:
//   task.dueTime  = "HH:MM" | null  – Uhrzeit der Aufgabe (Basis für die Erinnerung)
//   task.remindAt = number | null   – MINUTES vor der Uhrzeit (0 = „Zum Termin").
//                                     null/fehlend => keine Erinnerung.
// Gefeierte Erinnerungen liegen NICHT im State, sondern in einem eigenen
// localStorage-Key (Desktop: "todo-reminders-fired-v1", Mobile: Analog-Key),
// damit der State schlank bleibt. Gespeichert wird eine Liste von {id, ft}-Einträgen:
// Eine Erinnerung feuert pro Task UND pro Feuer-Zeitpunkt genau einmal — wird die
// Zeit später editiert, feuert sie erneut (Re-Arm).
//
// Wichtig (Doku): Erinnerungen feuern NUR, solange die App geöffnet ist –
// kein Push, kein Backend, kein Service-Worker (bewusste Prototyp-Grenze).
// Überfällige Erinnerungen (Feuer-Zeitpunkt in der Vergangenheit) werden
// beim nächsten Check sofort ausgelöst.

// Auswahl-Optionen für die Erinnerung (Minuten vor der Uhrzeit; 0 = „Zum Termin").
const REMIND_OPTIONS = [
  { v: 0, label: "Zum Termin" },
  { v: 5, label: "5 Min. vorher" },
  { v: 15, label: "15 Min. vorher" },
  { v: 30, label: "30 Min. vorher" },
  { v: 60, label: "1 Stunde vorher" },
  { v: 120, label: "2 Stunden vorher" },
  { v: 1440, label: "1 Tag vorher" },
];

// Absoluter Zeitstempel (ms) des Erinnerungsauslösers; null = keine Erinnerung.
// Uhrzeit-Basis: task.dueTime (Editor) – Fallback auf task.time (Quick-Add/Altbestand),
// damit auch alte Aufgaben ohne dueTime erinnerbar sind.
function reminderFireTime(task) {
  if (!task || task.done || !task.due) return null;
  if (task.remindAt == null) return null;
  const timeStr = task.dueTime || task.time;
  if (!timeStr) return null;
  const m = String(timeStr).match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hh = parseInt(m[1], 10), mm = parseInt(m[2], 10);
  if (hh > 23 || mm > 59) return null;
  const d = parseISO(task.due);
  d.setHours(hh, mm, 0, 0);
  return d.getTime() - task.remindAt * 60000;
}

// Menschenlesbares Erinnerungs-Label (leer, wenn keine Erinnerung gesetzt ist).
function remindLabel(task) {
  if (!task || task.remindAt == null) return "";
  if (!task.dueTime && !task.time) return "";
  const opt = REMIND_OPTIONS.find(o => o.v === task.remindAt);
  if (opt) return opt.label;
  const m = task.remindAt;
  if (m >= 1440 && m % 1440 === 0) return (m / 1440) + (m / 1440 === 1 ? " Tag" : " Tage") + " vorher";
  if (m >= 60 && m % 60 === 0) return (m / 60) + (m / 60 === 1 ? " Stunde" : " Stunden") + " vorher";
  return m + " Min. vorher";
}

// Gefeierte Erinnerungen aus localStorage laden ({id, ft}[]-Liste).
function loadFiredReminders(key) {
  try {
    const raw = localStorage.getItem(key);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter(f => f && typeof f.id === "string") : [];
  } catch (e) { return []; }
}
function saveFiredReminders(key, fired) {
  try { localStorage.setItem(key, JSON.stringify(fired)); } catch (e) { /* Storage voll o. ä. */ }
}

// Welche Erinnerungen sind fällig? `fired` ist die persistente {id, ft}[]-Liste
// (wird mutiert; nach dem Aufruf über saveFn speichern). Rückgabe: fällige Tasks.
// Regeln:
//   - feuert, wenn Feuer-Zeitpunkt <= jetzt, Task nicht erledigt, Erinnerung gesetzt
//   - genau einmal pro (Task, Feuer-Zeitpunkt); nach Zeit-Edit erneut (Re-Arm)
//   - Einträge gelöschter Tasks (oder Tasks ohne Erinnerung) werden weggeräumt
function checkReminders(tasks, fired, saveFn) {
  const now = Date.now();
  const due = [];
  tasks.forEach(t => {
    const ft = reminderFireTime(t);
    if (ft == null || ft > now) return;
    if (fired.some(f => f.id === t.id && f.ft === ft)) return;
    due.push(t);
    fired.push({ id: t.id, ft });
  });
  const liveIds = new Set(tasks.map(t => t.id));
  for (let i = fired.length - 1; i >= 0; i--) {
    if (!liveIds.has(fired[i].id)) fired.splice(i, 1);
  }
  if (due.length && saveFn) saveFn();
  return due;
}