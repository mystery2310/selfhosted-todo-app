// ---------- Bestätigungs-Dialog im App-Stil (statt confirm()) ----------
function askConfirm(title, text, okLabel = "Löschen") {
  return new Promise(resolve => {
    $("#confirmTitle").textContent = title;
    $("#confirmText").textContent = text;
    $("#confirmOk").textContent = okLabel;
    const dlg = $("#confirmDialog");
    const done = v => { dlg.close(); $("#confirmOk").onclick = $("#confirmCancel").onclick = dlg.onclick = null; resolve(v); };
    $("#confirmOk").onclick = () => done(true);
    $("#confirmCancel").onclick = () => done(false);
    dlg.onclick = e => { if (e.target === dlg) done(false); };
    dlg.addEventListener("cancel", () => done(false), { once: true });
    dlg.showModal();
  });
}

// ---------- Projekte ----------
async function deleteList(id) {
  if (!await askConfirm("Projekt löschen?", "Die Aufgaben darin bleiben erhalten (ohne Projekt).")) return;
  state.lists = state.lists.filter(l => l.id !== id);
  state.tasks.forEach(t => { if (t.listId === id) t.listId = null; });
  if (state.view === id) state.view = "all";
  save(); render();
}

// ---------- Quick Add ----------
function renderQuickHints(raw) {
  const box = $("#quickHints");
  const parsed = parseQuickAdd(raw);
  if (!parsed.hints.length) { box.style.display = "none"; box.innerHTML = ""; return; }
  box.innerHTML = "";
  parsed.hints.forEach(h => {
    const c = document.createElement("span");
    c.className = "qh qh-" + h.type;
    if (h.type === "proj" && h.color) c.style.borderColor = h.color;
    c.textContent = h.label;
    box.appendChild(c);
  });
  box.style.display = "flex";
}

if ($("#newTitle")) $("#newTitle").addEventListener("input", e => renderQuickHints(e.target.value));

$("#addForm").addEventListener("submit", e => {
  e.preventDefault();
  if (!$("#newTitle")) return;
  const parsed = parseQuickAdd($("#newTitle").value);
  const title = parsed.title;
  if (!title) return;
  const maxOrder = Math.max(-1, ...state.tasks.map(t => t.order ?? 0));
  // Priorität: Token (!n) schlägt Dropdown; Datum: Feld schlägt Token
  const prioFromField = parseInt($("#newPriority").value, 10) || 0;
  state.tasks.push({
    id: uid(),
    title,
    desc: $("#newDesc").value.trim(),
    listId: parsed.listId || (state.lists.some(l => l.id === state.view) ? state.view : null),
    due: $("#newDue").value || parsed.due || (state.mode === "calendar" ? state.calAnchor : null),
    time: parsed.time || null,
    dueTime: parsed.time || null, // Erinnerungsbasis (v0.9.8); bleibt mit `time` synchron
    priority: parsed.priority !== null ? parsed.priority : prioFromField,
    labels: parsed.labels || [],
    repeat: parsed.repeat || null,
    subtasks: [],
    done: false,
    order: maxOrder + 1,
  });
  save();
  if ($("#newTitle")) { $("#newTitle").value = ""; $("#newDue").value = ""; $("#newDesc").value = ""; }
  if ($("#newPriority")) $("#newPriority").value = "0";
  if ($("#quickHints")) $("#quickHints").style.display = "none";
  render();
  if ($("#newTitle")) $("#newTitle").focus();
});

// ---------- Überfällig: alle auf heute verschieben ----------
$("#rescheduleAllBtn").onclick = async () => {
  if (!await askConfirm("Alle auf heute verschieben?", "Alle überfälligen Aufgaben bekommen das Datum heute.", "Verschieben")) return;
  state.tasks.forEach(t => { if (!t.done && t.due && t.due < todayStr()) t.due = todayStr(); });
  save(); render();
};

// ---------- Bulk-Editing: Aktionsleiste für markierte Aufgaben ----------
// Auswahl per Strg/Cmd-Klick auf eine Task-Zeile (siehe taskEl in app.js)
$("#bulkClear").onclick = () => { clearSelection(); };

// "Auswahl"-Modus in der Listenansicht an/aus: Klick wählt Tasks direkt aus,
// die Bulk-Leiste erscheint sobald etwas markiert ist.
$("#selectModeBtn").onclick = () => {
  state.selectMode = !state.selectMode;
  if (!state.selectMode) clearSelection();
  else save();
  render();
};

$("#bulkDone").onclick = () => {
  const tasks = selectedTasks().filter(t => !t.done);
  if (!tasks.length) return;
  const copies = []; // bei Wiederholern erzeugte neue Instanz – der Undo muss sie entfernen
  tasks.forEach(t => { if (t.repeat) { const c = toggleTask(t); if (c) copies.push(c); } else t.done = true; });
  clearSelection();
  showToast(tasks.length + " Aufgabe(n) erledigt", () => {
    const copyIds = new Set(copies.map(c => c.id));
    state.tasks = state.tasks.filter(x => !copyIds.has(x.id));
    tasks.forEach(t => { const x = state.tasks.find(y => y.id === t.id); if (x) x.done = false; });
    save(); render();
  });
};

$("#bulkDue").onchange = e => {
  const v = e.target.value;
  if (v === "") return;
  const tasks = selectedTasks();
  const snapshot = tasks.map(t => ({ id: t.id, due: t.due })); // alte Termine für den Undo
  tasks.forEach(t => {
    if (v === "clear") t.due = null;
    else t.due = fmtLocal(addDays(new Date(), parseInt(v, 10)));
  });
  e.target.value = "";
  save(); render();
  showToast(tasks.length + " Aufgabe(n): Datum gesetzt", () => {
    snapshot.forEach(s => { const x = state.tasks.find(y => y.id === s.id); if (x) x.due = s.due; });
    save(); render();
  });
};

$("#bulkPrio").onchange = e => {
  const v = e.target.value;
  if (v === "") return;
  const tasks = selectedTasks();
  const snapshot = tasks.map(t => ({ id: t.id, priority: t.priority }));
  tasks.forEach(t => { t.priority = parseInt(v, 10) || 0; });
  e.target.value = "";
  save(); render();
  showToast(tasks.length + " Aufgabe(n): Priorität gesetzt", () => {
    snapshot.forEach(s => { const x = state.tasks.find(y => y.id === s.id); if (x) x.priority = s.priority; });
    save(); render();
  });
};

$("#bulkDelete").onclick = async () => {
  const tasks = selectedTasks();
  if (!tasks.length) return;
  if (!await askConfirm(tasks.length + " Aufgabe(n) löschen?", "Das lässt sich nur über den Toast rückgängig machen.", "Löschen")) return;
  const snapshot = JSON.parse(JSON.stringify(tasks));
  const ids = new Set(tasks.map(t => t.id));
  state.tasks = state.tasks.filter(t => !ids.has(t.id));
  clearSelection();
  showToast(snapshot.length + " Aufgabe(n) gelöscht", () => {
    snapshot.forEach(t => state.tasks.push(t));
    save(); render();
  });
};

// ---------- Task-Details (Todoist-Optik, Änderungen werden sofort gespeichert) ----------
// Erinnerungsauswahl befüllen (Single Source of Truth: REMIND_OPTIONS in shared.js).
// value "" = keine Erinnerung; sonst Minuten vor der Uhrzeit.
function fillRemindOptions(selected) {
  const sel = $("#editRemind");
  sel.innerHTML = '<option value="">Ohne Erinnerung</option>' +
    REMIND_OPTIONS.map(o => `<option value="${o.v}">${o.label}</option>`).join("");
  sel.value = selected == null ? "" : String(selected);
  if (sel._syncStyled) sel._syncStyled(); // stilisierte Schaltfläche spiegeln
}

function openEdit(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return;
  editingId = id;
  const ln = state.lists.find(l => l.id === task.listId);
  $("#tdProj").textContent = ln ? "# " + ln.name : "Ohne Projekt";
  $("#editTitle").value = task.title;
  $("#editDesc").value = task.desc || "";
  $("#editDue").value = task.due || "";
  $("#editTime").value = task.dueTime || task.time || "";
  fillRemindOptions(task.remindAt);
  $("#editPriority").value = String(task.priority);
  renderRepeatUI(task.repeat);
  const sel = $("#editList");
  sel.innerHTML = '<option value="">— Ohne Projekt —</option>' +
    state.lists.map(l => `<option value="${l.id}" ${task.listId === l.id ? "selected" : ""}>${l.name}</option>`).join("");
  updateCheck();
  renderSubtaskList(task);
  renderLabelPicker(task);
  renderComments(task);
  $("#subtaskAddRow").style.display = "none";
  $("#tdMenu").style.display = "none";
  $("#editDialog").showModal();
  $("#editTitle").focus();
  $("#editTitle").select();
}

function openTask() { return state.tasks.find(t => t.id === editingId); }

function updateCheck() {
  const t = openTask();
  $("#tdCheck").classList.toggle("done", !!t?.done);
}
// Label-Entwurf für den NEUEN Task-Dialog: renderLabelPicker schreibt herein,
// createTaskFromDraft übernimmt die Auswahl beim ersten Anlegen (Fix: Labels
// gingen bisher verloren, weil der Picker ein Dummy-Objekt bekam).
let newTaskDraft = null;
function createTaskFromDraft() {
  const title = $("#editTitle").value.trim();
  if (!title) return null;
  const listSel = $("#editList").value;
  const t = {
    id: uid(), title,
    desc: $("#editDesc").value.trim(),
    listId: listSel || null,
    due: $("#editDue").value || null,
    time: $("#editTime").value || null,
    dueTime: $("#editTime").value || null, // Erinnerungsbasis (v0.9.8), synchron zu `time`
    remindAt: $("#editRemind").value === "" ? null : parseInt($("#editRemind").value, 10),
    priority: parseInt($("#editPriority").value, 10) || 0,
    labels: newTaskDraft ? newTaskDraft.labels.slice() : [],
    subtasks: [], comments: [],
    done: false,
    order: Math.max(-1, ...state.tasks.map(x => x.order ?? 0)) + 1,
  };
  state.tasks.push(t);
  save();
  return t;
}

// Titel / Notiz: bei Enter oder Blur speichern
$("#editTitle").addEventListener("change", e => {
  if (editingId === null) { // neuer Task-Dialog: Titel ist der Schlüssel => anlegen
    const t = createTaskFromDraft();
    if (t) {
      editingId = t.id;
      const ln = state.lists.find(l => l.id === t.listId);
      $("#tdProj").textContent = ln ? "# " + ln.name : "Ohne Projekt";
      render();
    }
    return;
  }
  const t = openTask(); if (!t) return;
  t.title = e.target.value.trim() || t.title;
  e.target.value = t.title;
  save(); render();
});
$("#editTitle").addEventListener("keydown", e => {
  if (e.key === "Enter") { e.preventDefault(); e.target.blur(); }
});
$("#editDesc").addEventListener("change", e => {
  if (editingId === null) { createTaskFromDraft(); if (editingId === null) return; }
  const t = openTask(); if (!t) return;
  t.desc = e.target.value.trim(); save(); render();
});
$("#editDue").addEventListener("change", e => {
  if (editingId === null) { createTaskFromDraft(); if (editingId === null) return; }
  const t = openTask(); if (!t) return;
  t.due = e.target.value || null; save(); render();
});
// Uhrzeit (v0.9.8): dueTime ist die Erinnerungsbasis, `time` bleibt das
// Anzeige-Feld (humanDue) – beide werden synchron gehalten.
$("#editTime").addEventListener("change", e => {
  if (editingId === null) { createTaskFromDraft(); if (editingId === null) return; }
  const t = openTask(); if (!t) return;
  t.dueTime = e.target.value || null;
  t.time = e.target.value || null;
  save(); render();
});
// Erinnerung: Minuten vor der Uhrzeit (0 = „Zum Termin"); "" = keine Erinnerung.
$("#editRemind").addEventListener("change", e => {
  if (editingId === null) { createTaskFromDraft(); if (editingId === null) return; }
  const t = openTask(); if (!t) return;
  t.remindAt = e.target.value === "" ? null : parseInt(e.target.value, 10);
  save(); render();
});
$("#editPriority").addEventListener("change", e => {
  if (editingId === null) { createTaskFromDraft(); if (editingId === null) return; }
  const t = openTask(); if (!t) return;
  t.priority = parseInt(e.target.value, 10); save(); render();
});

// ---------- Wiederholung im Aufgaben-Dialog ----------
// Auswahl: Nie / Täglich / Alle n Tage / Wöchentlich (+ Wochentage) / Alle n Wochen / Monatlich
function renderRepeatUI(rep) {
  const sel = $("#editRepeat");
  if (!sel) return;
  const row = sel.closest(".repeat-row");
  let val = "none", n = 1;
  if (rep) {
    n = rep.n || 1;
    if (rep.every === "daily") val = n > 1 ? "everydays" : "daily";
    else if (rep.every === "weekly") {
      // Wochentage haben Vorrang vor "Alle n Wochen"
      const days = (rep.weekdays && rep.weekdays.length) ? rep.weekdays : null;
      val = days ? "weekly" : (n > 1 ? "everyweeks" : "weekly");
    } else val = "monthly";
  }
  if (sel.value !== val) sel.value = val;
  // Styleschaltflaeche (aus styleSelect) auf den neuen Wert spiegeln
  if (typeof sel._syncStyled === "function") sel._syncStyled();
  const nWrap = $("#repeatWrap");
  $("#repeatN").value = n;
  $("#repeatUnit").textContent = val === "everyweeks" ? "Wochen" : "Tage";
  // "Alle n Tage/Wochen" => Zahlenfeld sichtbar, Dropdown per CSS ausgeblendet (Quick-Buttons wechseln die Option)
  const showN = (val === "everydays" || val === "everyweeks");
  nWrap.style.display = showN ? "" : "none";
  sel.style.display = "";
  row.style.display = "";
  // Wochentags-Auswahl nur bei "Wöchentlich"; data-dow = JS-Index (getDay(): So=0, Mo=1, …)
  const wkWrap = $("#repeatWeekdays");
  wkWrap.style.display = val === "weekly" ? "" : "none";
  const wd = (rep && rep.weekdays) || [];
  wkWrap.querySelectorAll(".repeat-day").forEach(b => {
    b.classList.toggle("on", wd.includes(parseInt(b.dataset.dow, 10)));
  });
  // Quick-Buttons: aktive Option hervorheben
  const qWrap = $("#repeatQuick");
  if (qWrap) {
    qWrap.querySelectorAll("button[data-repeat]").forEach(b => {
      b.classList.toggle("on", b.dataset.repeat === val);
    });
  }
}

function currentRepeat() {
  const sel = $("#editRepeat");
  const v = sel.value;
  if (v === "none") return null;
  const n = Math.max(1, parseInt($("#repeatN").value, 10) || 1);
  if (v === "daily") return { every: "daily", n: 1 };
  if (v === "everydays") return { every: "daily", n };
  if (v === "everyweeks") return { every: "weekly", n };
  if (v === "monthly") return { every: "monthly", n: 1 };
  // weekly: markierte Wochentage (vorher) oder n-Wochen-Rhythmus
  const days = [...$("#repeatWeekdays").querySelectorAll(".repeat-day.on")].map(b => parseInt(b.dataset.dow, 10));
  if (days.length) return { every: "weekly", n: 1, weekdays: days };
  return { every: "weekly", n };
}
$("#editRepeat").addEventListener("change", () => {
  renderRepeatUI(currentRepeat());
  if (editingId === null) { createTaskFromDraft(); if (editingId === null) return; }
  const t = openTask(); if (!t) return;
  t.repeat = currentRepeat(); save(); render();
});
$("#repeatN").addEventListener("change", () => {
  if (editingId === null) return; // neuer Task ohne Titel: ignorieren
  const t = openTask(); if (!t) return;
  t.repeat = currentRepeat(); save(); render();
});

$("#repeatWeekdays").addEventListener("click", e => {
  const b = e.target.closest(".repeat-day");
  if (!b) return;
  b.classList.toggle("on");
  if (editingId === null) return;
  const t = openTask(); if (!t) return;
  t.repeat = currentRepeat(); save(); render();
});

// Quick-Buttons unter der Wiederholung (wie beim Datum: 1 Klick, aktive Option hervorgehoben)
$("#repeatQuick").addEventListener("click", e => {
  const b = e.target.closest("button[data-repeat]");
  if (!b) return;
  const sel = $("#editRepeat");
  const v = b.dataset.repeat;
  if (v === "none") {
    // mevcut Wochentage/Intervall zurücksetzen
    document.querySelectorAll("#repeatWeekdays .repeat-day").forEach(d => d.classList.remove("on"));
    $("#repeatN").value = 1;
  } else if ((v === "everydays" || v === "everyweeks") && (!$("#repeatN").value || $("#repeatN").value == 1)) {
    $("#repeatN").value = 2; // sinnvolle Vorgabe, damit der Rhythmus sichtbar wirkt
  }
  sel.value = v;
  renderRepeatUI(currentRepeat());
  if (editingId === null) { createTaskFromDraft(); if (editingId === null) return; }
  const t = openTask(); if (!t) return;
  t.repeat = currentRepeat(); save(); render();
});
$("#editList").addEventListener("change", e => {
  if (editingId === null) { createTaskFromDraft(); if (editingId === null) return; }
  const t = openTask(); if (!t) return;
  t.listId = e.target.value || null;
  const ln = state.lists.find(l => l.id === t.listId);
  $("#tdProj").textContent = ln ? "# " + ln.name : "Ohne Projekt";
  save(); render();
});
$("#tdCheck").onclick = () => {
  const t = openTask(); if (!t) return;
  t.done = !t.done; updateCheck(); save(); render();
};

// Kopfzeile: Schließen, Vor/Zurück, ⋯-Menü
$("#tdClose").onclick = () => $("#editDialog").close();
function navTask(dir) {
  const sorted = state.tasks.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const idx = sorted.findIndex(t => t.id === editingId);
  const next = sorted[idx + dir];
  if (next) openEdit(next.id);
}
$("#tdPrev").onclick = () => navTask(-1);
$("#tdNext").onclick = () => navTask(1);
$("#tdMore").onclick = () => {
  const m = $("#tdMenu");
  m.style.display = m.style.display === "none" ? "block" : "none";
};
$("#editDialog").addEventListener("click", e => {
  if (!e.target.closest("#tdMore") && !e.target.closest("#tdMenu")) $("#tdMenu").style.display = "none";
  // Klick auf den Dialog-Rand/Backdrop schließt (wie Todoist)
  if (e.target === $("#editDialog")) $("#editDialog").close();
});
$("#tdDelete").onclick = () => {
  const task = openTask(); if (!task) return;
  const snapshot = JSON.parse(JSON.stringify(task));
  state.tasks = state.tasks.filter(t => t.id !== editingId);
  save(); $("#editDialog").close(); render();
  showToast("Aufgabe gelöscht", () => { state.tasks.push(snapshot); save(); render(); });
};
$("#tdDup").onclick = () => {
  const t = openTask(); if (!t) return;
  const copy = JSON.parse(JSON.stringify(t));
  copy.id = uid(); copy.title = t.title + " (Kopie)"; copy.done = false;
  copy.subtasks = (copy.subtasks || []).map(s => ({ ...s, done: false }));
  state.tasks.push(copy);
  save(); render(); openEdit(copy.id);
};

// Unteraufgaben
function renderSubtaskList(task) {
  const wrap = $("#subtaskList");
  wrap.innerHTML = "";
  (task.subtasks || []).forEach(s => {
    const row = document.createElement("div");
    row.className = "subtask-row" + (s.done ? " done" : "");
    const cb = document.createElement("button");
    cb.type = "button"; cb.className = "subtask-check" + (s.done ? " done" : "");
    cb.onclick = () => { s.done = !s.done; save(); render(); renderSubtaskList(task); };
    const title = document.createElement("span");
    title.className = "subtask-title"; title.textContent = s.title;
    const del = document.createElement("button");
    del.type = "button"; del.className = "subtask-del"; del.textContent = "✕"; del.title = "Löschen";
    del.onclick = () => { task.subtasks = task.subtasks.filter(x => x.id !== s.id); save(); render(); renderSubtaskList(task); };
    row.append(cb, title, del);
    wrap.appendChild(row);
  });
}
$("#subtaskToggle").onclick = () => {
  const row = $("#subtaskAddRow");
  const show = row.style.display === "none";
  row.style.display = show ? "flex" : "none";
  if (show) $("#subtaskInput").focus();
};
function addSubtask() {
  const t = openTask(); if (!t) return;
  const val = $("#subtaskInput").value.trim();
  if (!val) return;
  t.subtasks = t.subtasks || [];
  t.subtasks.push({ id: uid(), title: val, done: false });
  $("#subtaskInput").value = "";
  save(); render(); renderSubtaskList(t);
  $("#subtaskInput").focus();
}
$("#subtaskAddBtn").onclick = addSubtask;
$("#subtaskInput").addEventListener("keydown", e => {
  if (e.key === "Enter") { e.preventDefault(); addSubtask(); }
});

// Labels im Dialog zuweisen
function renderLabelPicker(task) {
  const wrap = $("#editLabels");
  wrap.innerHTML = "";
  if (!state.labels.length) {
    const hint = document.createElement("span");
    hint.className = "hint"; hint.textContent = "Noch keine Labels.";
    wrap.appendChild(hint);
    return;
  }
  state.labels.forEach(lb => {
    const chip = document.createElement("button");
    chip.type = "button";
    const on = (task.labels || []).includes(lb.id);
    chip.className = "label-chip" + (on ? " on" : "");
    chip.style.color = lb.color;
    chip.style.borderColor = on ? lb.color : "var(--border)";
    chip.style.background = on ? lb.color + "22" : "none";
    chip.textContent = lb.name;
    chip.onclick = () => {
      // Nach dem Anlegen (editingId gesetzt) muss der Chip am echten Task
      // schreiben, nicht mehr am neuenTaskDraft – sonst gehen Klicks verloren.
      const tgt = openTask() || task;
      tgt.labels = tgt.labels || [];
      const i = tgt.labels.indexOf(lb.id);
      if (i >= 0) tgt.labels.splice(i, 1); else tgt.labels.push(lb.id);
      save(); render(); renderLabelPicker(tgt);
    };
    wrap.appendChild(chip);
  });
}

// Kommentare (einfach: nur Text, wer = lokaler Nutzer „M“)
function renderComments(task) {
  const wrap = $("#commentList");
  wrap.innerHTML = "";
  (task.comments || []).forEach(c => {
    const row = document.createElement("div");
    row.className = "comment-item";
    const av = document.createElement("span");
    av.className = "comment-avatar"; av.textContent = "M";
    const txt = document.createElement("span");
    txt.className = "comment-text"; txt.textContent = c.text;
    const del = document.createElement("button");
    del.type = "button"; del.className = "comment-del"; del.textContent = "✕"; del.title = "Löschen";
    del.onclick = () => { task.comments = task.comments.filter(x => x.id !== c.id); save(); render(); renderComments(task); };
    row.append(av, txt, del);
    wrap.appendChild(row);
  });
}
$("#commentInput").addEventListener("keydown", e => {
  if (e.key !== "Enter") return;
  const t = openTask(); if (!t) return;
  const text = e.target.value.trim();
  if (!text) return;
  t.comments = t.comments || [];
  t.comments.push({ id: uid(), text, ts: Date.now() });
  e.target.value = "";
  save(); render(); renderComments(t);
});
$("#dueQuick").addEventListener("click", e => {
  const b = e.target.closest("button[data-days]");
  if (!b) return;
  if (b.dataset.days === "clear") $("#editDue").value = "";
  else $("#editDue").value = fmtLocal(addDays(new Date(), parseInt(b.dataset.days, 10)));
  $("#editDue").dispatchEvent(new Event("change")); // sofort speichern wie beim manuellen Datum
});
$("#timeQuick").addEventListener("click", e => {
  const b = e.target.closest("button[data-time]");
  if (!b) return;
  if (b.dataset.time === "clear") $("#editTime").value = "";
  else $("#editTime").value = b.dataset.time;
  $("#editTime").dispatchEvent(new Event("change")); // sofort speichern wie beim manuellen Datum
});

// ---------- Neues/bearbeitetes Projekt Dialog ----------
let editingListId = null;

function openListDialog(id) {
  // Sicherheits-Reset: hängengebliebenen ⋯-Menue-State zuruecksetzen,
  // damit der Dialog immer oeffnet (auch nach vorheriger Bearbeitung)
  try { closeProjMenu(); } catch (e) {}
  editingListId = id || null;
  const p = editingListId && state.lists.find(x => x.id === editingListId);
  $("#listDialogTitle").textContent = p ? "Projekt bearbeiten" : "Neues Projekt";
  $("#listSave").textContent = p ? "Speichern" : "Anlegen";
  $("#listNameInput").value = p ? p.name : "";
  const swatches = document.querySelectorAll("#colorPicker .color-swatch");
  const wanted = p ? p.color : swatches[4].dataset.color; // neu: Blau vorbelegt
  let matched = false;
  swatches.forEach(s => {
    const sel = s.dataset.color === wanted;
    if (sel) matched = true;
    s.classList.toggle("selected", sel);
  });
  if (!matched) swatches[0].classList.add("selected");
  // Symbol-Auswahl (leer = kein Symbol / klassischer Punkt)
  const symWanted = p ? (p.symbol || "") : "";
  let symMatched = false;
  document.querySelectorAll("#symbolPicker .symbol-swatch").forEach(s => {
    const sel = (s.dataset.symbol || "") === symWanted;
    if (sel && s.dataset.symbol) symMatched = true;
    s.classList.toggle("selected", sel);
  });
  if (!symMatched) {
    const none = document.querySelector('#symbolPicker .symbol-swatch[data-symbol=""]');
    if (none) none.classList.add("selected");
  }
  $("#listDialog").showModal();
}

$("#newListBtn").onclick = () => openListDialog(null);
// „＋ Aufgabe hinzufügen" (Sidebar, wie Todoist): leerer Bearbeitungsdialog.
// Wiederverwendbar, z. B. mit vorbelegtem Datum aus Spalten-Ansichten.
function openNewTaskDialog(dueIso) {
  editingId = null;
  $("#tdCheck").classList.remove("done");
  $("#tdProj").textContent = "Neue Aufgabe";
  $("#editTitle").value = "";
  $("#editDesc").value = "";
  $("#editDue").value = dueIso || "";
  $("#editTime").value = "";
  fillRemindOptions(null);
  $("#editPriority").value = "0";
  renderRepeatUI(null);
  const sel = $("#editList");
  sel.innerHTML = '<option value="">— Ohne Projekt —</option>' +
    state.lists.map(l => `<option value="${l.id}">${l.name}</option>`).join("");
  renderSubtaskList({ subtasks: [] });
  newTaskDraft = { labels: [] };
  renderLabelPicker(newTaskDraft);
  renderComments({ comments: [] });
  $("#subtaskAddRow").style.display = "none";
  $("#tdMenu").style.display = "none";
  $("#editDialog").showModal();
  $("#editTitle").focus();
}
$("#newTaskBtn").onclick = () => openNewTaskDialog(null);
$("#colorPicker").addEventListener("click", e => {
  const s = e.target.closest(".color-swatch");
  if (!s) return;
  document.querySelectorAll("#colorPicker .color-swatch").forEach(x => x.classList.remove("selected"));
  s.classList.add("selected");
});
$("#symbolPicker").addEventListener("click", e => {
  const s = e.target.closest(".symbol-swatch");
  if (!s) return;
  document.querySelectorAll("#symbolPicker .symbol-swatch").forEach(x => x.classList.remove("selected"));
  s.classList.add("selected");
});
$("#listSave").onclick = () => {
  const name = $("#listNameInput").value.trim();
  if (!name) return;
  const sel = document.querySelector("#colorPicker .color-swatch.selected");
  const color = sel ? sel.dataset.color : "#64748b";
  const symSel = document.querySelector("#symbolPicker .symbol-swatch.selected");
  const symbol = symSel ? (symSel.dataset.symbol || "") : "";
  if (editingListId) {
    const p = state.lists.find(x => x.id === editingListId);
    if (p) { p.name = name; p.color = color; p.symbol = symbol; }
  } else {
    state.lists.push({ id: uid(), name, color, symbol });
  }
  editingListId = null;
  save(); closeListDialog(); render();
};
$("#listCancel").onclick = () => closeListDialog();

function closeListDialog() {
  editingListId = null;
  const dlg = $("#listDialog");
  if (dlg.open) dlg.close();
  // Backdrop-Klick schliesst (wie im Task-Dialog)
  dlg.onclick = e => { if (e.target === dlg) closeListDialog(); };
}

// Backdrop-Klick + Esc schliessen den Projekt-Dialog (wie #editDialog)
$("#listDialog").addEventListener("click", e => {
  if (e.target === $("#listDialog")) closeListDialog();
});
$("#listDialog").addEventListener("cancel", () => closeListDialog());

// ---------- Nav / filter / search ----------
document.querySelectorAll("[data-view]").forEach(b => {
  b.onclick = () => { state.view = b.dataset.view; state.mode = "list"; activeFilterId = null; save(); render(); };
});

// Sanitize des Views passiert inzwischen in initState() (app.js): als
// Top-Level-Code hier griff er auf `state` zu, bevor es initialisiert war.
document.querySelectorAll("[data-filter]").forEach(b => {
  b.onclick = () => { state.filter = b.dataset.filter; activeFilterId = null; render(); };
});
$("#searchInput").addEventListener("input", e => { searchQuery = e.target.value.trim(); activeFilterId = null; render(); });

// ---------- Theme (v0.9.8: Hell/Dunkel/Automatisch) ----------
// Modi: "light" | "dark" | "auto". "auto" folgt der System-Einstellung
// (matchMedia) und wechselt live, wenn das System umschaltet.
// Gespeichert wird der Modus (nicht das effektiv aktive Theme) in "todo-theme".
// Der Header-Button durchläuft die drei Modi; das Einstellungs-Dialog
// (#settingsTheme) setzt sie direkt. Beide teilen sich applyTheme().
const themeBtn = $("#themeBtn");
const THEME_MODES = ["light", "dark", "auto"];
const THEME_ICONS = { light: "☀", dark: "🌙", auto: "🖥" };
function themeMode() {
  const stored = localStorage.getItem("todo-theme");
  return THEME_MODES.includes(stored) ? stored : "auto";
}
function systemDark() { return matchMedia("(prefers-color-scheme: dark)").matches; }
function applyTheme(mode) {
  if (!THEME_MODES.includes(mode)) mode = "auto";
  const t = mode === "auto" ? (systemDark() ? "dark" : "light") : mode;
  document.body.dataset.theme = t;
  themeBtn.textContent = THEME_ICONS[mode];
  themeBtn.title = mode === "auto" ? "Theme: Automatisch (System)" : mode === "dark" ? "Theme: Dunkel" : "Theme: Hell";
  localStorage.setItem("todo-theme", mode);
  // Auswahl im Einstellungs-Dialog synchron halten (falls offen)
  document.querySelectorAll("#settingsTheme [data-theme-set]").forEach(b =>
    b.classList.toggle("active", b.dataset.themeSet === mode));
}
themeBtn.onclick = () => applyTheme(THEME_MODES[(THEME_MODES.indexOf(themeMode()) + 1) % 3]);
// Modus "auto": live auf System-Wechsel reagieren
try {
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (themeMode() === "auto") applyTheme("auto");
  });
} catch (e) { /* ältere Browser ohne addEventListener auf MQL */ }
applyTheme(themeMode());
// ---------- Toast / Undo ----------
let toastTimer = null;
function showToast(msg, undoFn, duration = 6000) {
  let t = $("#toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "toast";
    document.body.appendChild(t);
  }
  t.innerHTML = "";
  const span = document.createElement("span");
  span.textContent = msg;
  t.appendChild(span);
  if (undoFn) {
    const btn = document.createElement("button");
    btn.textContent = "Rückgängig";
    btn.onclick = () => { undoFn(); hideToast(); };
    t.appendChild(btn);
  }
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, duration);
}
function hideToast() { $("#toast")?.classList.remove("show"); }

// ---------- Erinnerungen (v0.9.8) ----------
// Scheduler: alle 30 s + ein Check direkt beim App-Start.
// Wichtig (Doku): Erinnerungen feuern NUR, solange die App geöffnet ist –
// kein Push, kein Backend, kein Service-Worker (bewusste Prototyp-Grenze).
// Gefeierte Erinnerungen liegen in einem eigenen Storage-Key (nicht im State).
const REMIND_FIRED_KEY = "todo-reminders-fired-v1";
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

function remindBody(task) {
  const parts = [];
  if (task.due) parts.push(humanDue(task.due, task));
  const rl = remindLabel(task);
  if (rl) parts.push(rl);
  return parts.join(" · ");
}

// Eine fällige Erinnerung ausgeben: Notification API, sonst Toast-Fallback.
function fireReminder(task) {
  const body = remindBody(task);
  if (notifPermission() === "granted") {
    try {
      new Notification("⏰ " + task.title, { body: body || undefined, tag: "todo-remind-" + task.id });
      return;
    } catch (e) { /* z. B. ungültiger Kontext → Fallback unten */ }
  }
  showToast("⏰ " + task.title + (body ? " · " + body : ""), () => openEdit(task.id), 8000);
}

function tickReminders() {
  if (state.remindersEnabled === false) return; // in den Einstellungen ausgeschaltet
  const due = checkReminders(state.tasks, firedReminders,
    () => saveFiredReminders(REMIND_FIRED_KEY, firedReminders));
  due.forEach(fireReminder);
}

function startReminderScheduler() {
  if (remindTimer) return; // nur einmal starten
  remindTimer = setInterval(tickReminders, 30000);
  tickReminders(); // Check direkt beim Start (überfällige Erinnerungen sofort)
}

// Test-Haken (headless/CDP): Produktions-Logik hängt nicht daran.
if (window.__todo) {
  window.__todo.remind = {
    tick: tickReminders,
    fired: () => firedReminders,
    key: REMIND_FIRED_KEY,
    permission: notifPermission,
    requestPermission: requestNotifPermission,
    fire: fireReminder,
  };
}

// ---------- Einstellungen (v0.9.8) ----------
// Modal-Dialog (⚙️ im Sidebar-Footer): Theme, Erinnerungen, Daten, Info.
// Inhaltliche Schwerpunkte liegen im HTML (#settingsDialog); hier nur Verdrahtung.
const settingsDialog = $("#settingsDialog");

function updateNotifStatus() {
  const status = $("#settingsNotifStatus");
  const btn = $("#settingsNotifBtn");
  if (!notifAvailable()) {
    status.textContent = "Dieser Browser unterstützt keine Benachrichtigungen – Erinnerung erscheint als Toast in der App.";
    btn.hidden = true;
  } else if (notifPermission() === "granted") {
    status.textContent = "✅ Browser-Benachrichtigungen erlaubt.";
    btn.hidden = true;
  } else if (notifPermission() === "denied") {
    status.textContent = "⚠️ Benachrichtigungen wurden blockiert (Browser-Einstellungen prüfen). Fallback: Toast in der App.";
    btn.hidden = true;
  } else {
    status.textContent = "Noch nicht erlaubt.";
    btn.hidden = false;
  }
}

function syncSettingsUI() {
  document.querySelectorAll("#settingsTheme [data-theme-set]").forEach(b =>
    b.classList.toggle("active", b.dataset.themeSet === themeMode()));
  $("#settingsRemindToggle").checked = state.remindersEnabled !== false;
  updateNotifStatus();
  $("#settingsVersion").textContent = "Version " + window.APP_VERSION;
}

$("#settingsBtn").addEventListener("click", () => {
  syncSettingsUI();
  settingsDialog.showModal();
});
$("#settingsClose").addEventListener("click", () => settingsDialog.close());

// Theme: drei Modi direkt wählbar (Header-Button und Dialog nutzen applyTheme)
document.querySelectorAll("#settingsTheme [data-theme-set]").forEach(b => {
  b.addEventListener("click", () => applyTheme(b.dataset.themeSet));
});

// Erinnerungen global an/aus (state.remindersEnabled, Default an)
$("#settingsRemindToggle").addEventListener("change", (e) => {
  state.remindersEnabled = e.target.checked;
  save();
  showToast(state.remindersEnabled ? "🔔 Erinnerungen eingeschaltet" : "🔕 Erinnerungen ausgeschaltet");
});

// Browser-Berechtigung für Benachrichtigungen anfragen
$("#settingsNotifBtn").addEventListener("click", async () => {
  await requestNotifPermission();
  updateNotifStatus();
});

// Daten: Export als JSON-Datei
function exportJSON() {
  const payload = {
    app: "todo-desktop",
    version: window.APP_VERSION,
    exportedAt: new Date().toISOString(),
    data: state,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "todo-export-" + todayStr() + ".json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revocation verzögert, damit der Download sicher anläuft
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  showToast("Export gestartet ⬇️");
}
$("#settingsExport").addEventListener("click", exportJSON);

// Daten: Import aus JSON-Datei (ersetzt den gesamten Bestand)
function importJSONFromFile(file) {
  const reader = new FileReader();
  reader.onload = async () => {
    let data;
    try { data = JSON.parse(reader.result); }
    catch { showToast("❌ Datei ist kein gültiges JSON"); return; }
    // Eigenes Export-Wrapper-Format oder nackter State werden akzeptiert
    const incoming = (data && data.app === "todo-desktop" && data.data) ? data.data : data;
    if (!incoming || !Array.isArray(incoming.tasks) || !Array.isArray(incoming.lists)) {
      showToast("❌ Datei enthält keine ToDo-Daten"); return;
    }
    if (!await askConfirm("Importieren?",
        "Der komplette aktuelle Bestand (" + state.tasks.length + " Aufgaben, " +
        state.lists.length + " Projekte) wird ersetzt.", "Importieren")) return;
    state.tasks = incoming.tasks;
    state.lists = incoming.lists;
    state.labels = Array.isArray(incoming.labels) ? incoming.labels : [];
    state.view = "all"; state.filter = "open"; state.mode = "list";
    save(); render();
    settingsDialog.close();
    showToast("📥 Import abgeschlossen – " + state.tasks.length + " Aufgaben");
  };
  reader.onerror = () => showToast("❌ Datei konnte nicht gelesen werden");
  reader.readAsText(file);
}
$("#settingsImport").addEventListener("click", () => $("#settingsImportFile").click());
$("#settingsImportFile").addEventListener("change", (e) => {
  const f = e.target.files && e.target.files[0];
  if (f) importJSONFromFile(f);
  e.target.value = ""; // dieselbe Datei darf erneut gewählt werden
});

// Daten: Demo-Reset (localStorage leeren, neu laden → Seed kommt automatisch)
$("#settingsReset").addEventListener("click", async () => {
  if (!await askConfirm("Demo-Reset?",
      "Alle lokal gespeicherten Daten werden gelöscht und die App neu geladen.", "Zurücksetzen")) return;
  localStorage.removeItem(STORAGE_KEY);
  location.reload();
});

// Test-Haken (headless/CDP): Produktions-Logik hängt nicht daran.
if (window.__todo) {
  window.__todo.settings = {
    open: () => { syncSettingsUI(); settingsDialog.showModal(); },
    close: () => settingsDialog.close(),
    setTheme: applyTheme,
    themeMode,
  };
}

// ---------- ⋯-Menü für Aufgaben & Projekte (Todoist-Stil: Gruppen, Icons, Trenner) ----------
let projMenuEl = null;
let projMenuCloser = null; // Referenz auf den tatsaechlichen document-Listener
function closeProjMenu() {
  if (projMenuEl) { projMenuEl.remove(); projMenuEl = null; }
  if (projMenuCloser) {
    document.removeEventListener("pointerdown", projMenuCloser, true);
    projMenuCloser = null;
  }
}
function openProjMenu(anchor, id, kind) {
  closeProjMenu();
  const m = document.createElement("div");
  m.className = "proj-menu";

  // Item-Helfer: Icon + Label, optional Danger, optional Shortcut-Hinweis, optional Chevron
  const addBtn = (parent, icon, label, cls, fn, hint, chev) => {
    const b = document.createElement("button");
    if (cls) b.className = cls;
    const ic = document.createElement("span");
    ic.className = "pm-ico"; ic.textContent = icon;
    const tx = document.createElement("span");
    tx.className = "pm-label"; tx.textContent = label;
    b.append(ic, tx);
    if (hint) {
      const h = document.createElement("span");
      h.className = "pm-hint"; h.textContent = hint;
      b.appendChild(h);
    }
    if (chev) {
      const c = document.createElement("span");
      c.className = "pm-chev"; c.textContent = "›";
      b.appendChild(c);
    }
    if (fn) b.onclick = () => { closeProjMenu(); fn(); };
    parent.appendChild(b);
    return b;
  };
  // Wie addBtn, aber das Menü bleibt offen (fuer Untermenues wie „Projektoptionen“)
  const addBtnKeepOpen = (parent, icon, label, cls, fn, hint, chev) => {
    const b = document.createElement("button");
    if (cls) b.className = cls;
    const ic = document.createElement("span");
    ic.className = "pm-ico"; ic.textContent = icon;
    const tx = document.createElement("span");
    tx.className = "pm-label"; tx.textContent = label;
    b.append(ic, tx);
    if (hint) {
      const h = document.createElement("span");
      h.className = "pm-hint"; h.textContent = hint;
      b.appendChild(h);
    }
    if (chev) {
      const c = document.createElement("span");
      c.className = "pm-chev"; c.textContent = "›";
      b.appendChild(c);
    }
    if (fn) b.onclick = fn;
    parent.appendChild(b);
    return b;
  };
  const addSep = parent => {
    const s = document.createElement("div");
    s.className = "pm-sep";
    parent.appendChild(s);
  };
  const addHeader = (parent, icon, title, color) => {
    const h = document.createElement("div");
    h.className = "pm-header";
    if (color) {
      const d = document.createElement("span");
      d.className = "pm-dot"; d.style.background = color;
      h.appendChild(d);
    } else if (icon) {
      const ic = document.createElement("span");
      ic.className = "pm-ico"; ic.textContent = icon;
      h.appendChild(ic);
    }
    const t = document.createElement("b");
    t.textContent = title;
    h.appendChild(t);
    parent.appendChild(h);
  };

  // Haupt- und Untermenü-Container (Todoist: Untermenü erscheint rechts daneben)
  const main = document.createElement("div");
  main.className = "pm-main";
  m.appendChild(main);

  if (kind === "task") {
    const t = state.tasks.find(x => x.id === id);
    const list = t && t.listId && state.lists.find(l => l.id === t.listId);
    // Kopfzeile: Aufgabe im Projekt-Kontext (wie Todoist „In …")
    addHeader(main, "✓", t ? t.title : "Aufgabe", list ? list.color : null);
    addBtn(main, "✎", "Bearbeiten", "", () => openEdit(id));
    addBtn(main, "⧉", "Duplizieren", "", () => {
      if (!t) return;
      const copy = JSON.parse(JSON.stringify(t));
      copy.id = uid(); copy.title = t.title + " (Kopie)";
      copy.done = false; copy.order = (t.order ?? 0) + 0.5;
      state.tasks.push(copy); save(); render();
    });
    addSep(main);
    addBtn(main, "✓", t && t.done ? "Wieder öffnen" : "Erledigt", "", () => {
      if (!t) return;
      t.done = !t.done; save(); render();
    });
    addSep(main);
    addBtn(main, "🗑", "Löschen", "danger", () => {
      if (!t) return;
      const snapshot = JSON.parse(JSON.stringify(t));
      state.tasks = state.tasks.filter(x => x.id !== id);
      save(); render();
      showToast("Aufgabe gelöscht", () => { state.tasks.push(snapshot); save(); render(); });
    });
  } else {
    const l = state.lists.find(x => x.id === id);
    // Kopfzeile: farbiges Symbol + Projektname (wie Todoist)
    addHeader(main, l && l.symbol ? l.symbol : "#", l ? l.name : "Projekt", l ? (l.color || "#64748b") : null);
    // Haupt-Gruppe (ohne Kopf, wie Todoist-Overlay)
    addBtn(main, "＋", "Aufgabe hinzufügen", "", () => {
      state.view = id; state.mode = "list"; save(); render();
      $("#newTaskBtn").click();
    });
    addBtn(main, "✎", "Bearbeiten", "", () => { closeProjMenu(); openListDialog(id); });
    addBtn(main, "⧉", "Duplizieren", "", () => {
      if (!l) return;
      const copy = { id: uid(), name: l.name + " (Kopie)", color: l.color, symbol: l.symbol };
      state.lists.push(copy);
      save(); render();
    });
    addSep(main);
    // Untermenü „Projektoptionen": klappt im Menü selbst auf (ohne sub-mode-CSS-Trick)
    const subWrap = document.createElement("div");
    subWrap.className = "pm-sub-wrap";
    subWrap.style.display = "none";
    const optBtn = addBtnKeepOpen(main, "⚙", "Projektoptionen", "", () => {
      const open = subWrap.style.display === "none";
      subWrap.style.display = open ? "block" : "none";
      optBtn.querySelector(".pm-chev").textContent = open ? "⌄" : "›";
    }, null, true);
    addBtn(subWrap, "✓", "Erledigt anzeigen", "", () => {
      state.filter = "all"; save(); render();
    });
    addBtn(subWrap, "⧉", "Duplizieren", "", () => {
      if (!l) return;
      const copy = { id: uid(), name: l.name + " (Kopie)", color: l.color, symbol: l.symbol };
      state.lists.push(copy); save(); render();
    });
    main.appendChild(subWrap);
    addSep(main);
    addBtn(main, "🗑", "Löschen", "danger", () => deleteList(id));
  }
  document.body.appendChild(m);
  // Position unter dem Auslöser, am unteren/randigen ausweichen
  const r = anchor.getBoundingClientRect();
  const mw = 220, mh = m.offsetHeight || 80;
  let left = Math.min(r.left, window.innerWidth - mw - 8);
  let top = r.bottom + 4;
  if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 4);
  m.style.left = left + "px";
  m.style.top = top + "px";
  projMenuEl = m;
  // Schließen bei Klick außerhalb
  const closer = e => { if (!m.contains(e.target)) closeProjMenu(); };
  projMenuCloser = closer;
  setTimeout(() => document.addEventListener("pointerdown", closer, true), 0);
}


// ---------- Modus & Kalender-Steuerung ----------
$("#modeListBtn").onclick = () => { state.mode = "list"; save(); render(); };
$("#modeBoardBtn").onclick = () => { state.mode = "board"; save(); render(); };
$("#modeCalBtn").onclick = () => { state.mode = "calendar"; save(); render(); };
$("#calWeekBtn").onclick = () => { state.calView = "week"; save(); render(); };
$("#calMonthBtn").onclick = () => { state.calView = "month"; save(); render(); };
$("#calAgendaBtn").onclick = () => { state.calView = "agenda"; save(); render(); };
$("#noDateBtn").onclick = () => { state.noDateOpen = !state.noDateOpen; save(); render(); };
$("#calPrev").onclick = () => shiftCal(-1);
$("#calNext").onclick = () => shiftCal(1);
$("#calToday").onclick = () => { state.calAnchor = todayStr(); save(); render(); };


// ---------- Filter & Sortierung ----------
// Manuelle Änderung hebt die Markierung eines angewandten gespeicherten
// Filters (activeFilterId) auf – die Auswahl passt dann nicht mehr dazu.
$("#prioFilter")?.addEventListener("change", e => { state.prioFilter = e.target.value; activeFilterId = null; save(); render(); });
$("#labelFilter")?.addEventListener("change", e => { state.labelFilter = e.target.value; activeFilterId = null; save(); render(); });
$("#sortSelect")?.addEventListener("change", e => { state.sort = e.target.value; activeFilterId = null; save(); render(); });

// ---------- Gespeicherte Filter (v0.9.8) ----------
// „💾 Aktuellen Filter merken": Name erfragen, Momentaufnahme der Auswahl
// speichern. Anwenden/Löschen passiert in app.js (applySavedFilter/
// deleteSavedFilter) – hier nur die Dialog-Verdrahtung.
const filterNameDialog = $("#filterNameDialog");
$("#saveFilterBtn").addEventListener("click", () => {
  $("#filterNameInput").value = "";
  filterNameDialog.showModal();
  setTimeout(() => $("#filterNameInput").focus(), 0);
});
$("#filterNameCancel").addEventListener("click", () => filterNameDialog.close());
$("#filterNameDialog").addEventListener("click", e => {
  if (e.target === filterNameDialog) filterNameDialog.close();
});
function submitFilterName() {
  const f = addSavedFilter($("#filterNameInput").value);
  if (!f) { showToast("Bitte einen Namen eingeben"); return; }
  filterNameDialog.close();
  showToast(`Filter „${f.name}“ gemerkt`);
}
$("#filterNameSave").addEventListener("click", submitFilterName);
$("#filterNameInput").addEventListener("keydown", e => {
  if (e.key === "Enter") { e.preventDefault(); submitFilterName(); }
});

// ---------- Labels verwalten ----------
let newLabelColor = "#2563eb"; // Blau vorbelegt wie bei Projekten
const labelSwatches = () => document.querySelectorAll("#newLabelColors .color-swatch");
function selectLabelColor(color) {
  newLabelColor = color;
  labelSwatches().forEach(s => {
    const on = s.dataset.color === color;
    s.classList.toggle("selected", on);
    s.title = s.dataset.color === color ? s.title.replace(" ✓", "") + " ✓" : s.title.replace(" ✓", "");
  });
}
$("#newLabelColors").addEventListener("click", e => {
  const s = e.target.closest(".color-swatch");
  if (s) selectLabelColor(s.dataset.color);
});

function renderLabelList() {
  const wrap = $("#labelListWrap");
  wrap.innerHTML = "";
  if (!state.labels.length) {
    const empty = document.createElement("div");
    empty.className = "label-empty";
    empty.textContent = "Noch keine Labels – unten neues Label anlegen.";
    wrap.appendChild(empty);
    return;
  }
  state.labels.forEach(lb => {
    const row = document.createElement("div");
    row.className = "label-row";
    const dot = document.createElement("span");
    dot.className = "label-dot"; dot.style.background = lb.color;
    const name = document.createElement("button");
    name.type = "button"; name.className = "label-name";
    name.textContent = lb.name; name.title = "Klicken zum Umbenennen";
    const del = document.createElement("button");
    del.type = "button"; del.className = "label-del"; del.textContent = "✕"; del.title = "Label löschen";
    name.onclick = () => startRename(lb, name, row);
    del.onclick = async () => {
      const used = state.tasks.filter(t => (t.labels || []).includes(lb.id)).length;
      const txt = used
        ? `„${lb.name}" wird von ${used} Aufgabe(n) entfernt.`
        : `„${lb.name}" wird gelöscht.`;
      if (!await askConfirm("Label löschen?", txt)) return;
      state.labels = state.labels.filter(x => x.id !== lb.id);
      state.tasks.forEach(t => { if (t.labels) t.labels = t.labels.filter(id => id !== lb.id); });
      if (state.labelFilter === lb.id) state.labelFilter = "all";
      save(); render(); renderLabelList();
    };
    row.append(dot, name, del);
    wrap.appendChild(row);
  });
}

function startRename(lb, nameBtn, row) {
  const input = document.createElement("input");
  input.type = "text"; input.className = "label-rename";
  input.value = lb.name; input.maxLength = 40;
  nameBtn.replaceWith(input);
  input.focus(); input.select();
  let done = false;
  const finish = saveIt => {
    if (done) return; done = true;
    const val = input.value.trim();
    const clash = saveIt && val && state.labels.some(x => x.id !== lb.id && x.name.toLowerCase() === val.toLowerCase());
    if (saveIt && !clash && val) {
      lb.name = val;
      save(); render();
    }
    renderLabelList();
    if (saveIt && !clash) $("#newLabelInput").focus();
  };
  input.addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); finish(true); }
    if (e.key === "Escape") { e.preventDefault(); done = true; renderLabelList(); }
  });
  input.addEventListener("blur", () => finish(true));
}

// ---------- Spaltenbreiten per Drag anpassen (Kopfzeilen-Griff) ----------
// Der Griff sitzt an der LINKEN Kante der Spalte, die Spalten sind rechts verankert
// (rechte Kante bleibt fix, die linke wandert). Deshalb gilt:
//   Maus nach links  => Spalte breiter, Maus nach rechts => Spalte schmaeler
//   neue Breite = Startbreite + (Start-X - aktuelles X)
// Der Trennstrich bleibt dadurch genau unter dem Mauszeiger.
const COL_SLOT_CLASS = { desc: "tslot-desc", prio: "tslot-prio", due: "tslot-due", proj: "tslot-proj", labels: "tslot-labels" };

// ---------- Device-Pixel-Raster fuer scharfe Trennstriche ----------
// Das "2px flackert zu 3px"-Problem kommt vom Browser-Zoom/Skalierung:
// Bei dpr 1.25 (z.B. 125% Zoom) sind 2 CSS-Pixel = 2.5 Geraete-Pixel.
// Der Browser zeigt dann mal 2, mal 3 sichtbare Pixel - je nachdem, wo die
// Linie gerade liegt. Der Bruchteil aendert sich beim Ziehen mit jeder
// Spaltenposition => Flackern. Zwei Fixes:
// Fix 1 (hier + CSS var): Strichbreite so waehlen, dass sie bei aktuellem
//   dpr exakt ganze Geraete-Pixel ergibt (bei 1.25: 2.4 CSS-Pixel = 3).
// Fix 2 (startColResize): Breite nur in 1/dpr-Schritten aendern, damit alle
//   Linien beim Ziehen auf dem Geraete-Pixel-Raster bleiben.
function applyGripPixelGrid() {
  const dpr = window.devicePixelRatio || 1;
  document.documentElement.style.setProperty("--grip-line-w", (Math.ceil(2 * dpr) / dpr) + "px");
}
applyGripPixelGrid();
window.addEventListener("resize", applyGripPixelGrid); // z.B. bei Zoom-Aenderung

function startColResize(e, key, slot, grip) {
  e.preventDefault();
  e.stopPropagation();
  const startX = e.clientX;
  const startW = slot.getBoundingClientRect().width;
  // Breiten-Quantisierung aufs Geraete-Pixel-Raster (100% Zoom: 1px-Schritte,
  // 125%: 0.8px-Schritte) - Linien bleiben waehrend des Ziehens ganzzahlig.
  const dpr = window.devicePixelRatio || 1;
  const step = 1 / dpr;
  const quant = w => Math.round(w / step) * step;
  const min = key === "prio" ? 28 : 60;
  const max = key === "prio" ? 120 : 480;
  const sel = "." + COL_SLOT_CLASS[key];
  let moved = false;

  grip.classList.add("resizing");
  document.body.style.cursor = "col-resize";
  document.body.style.userSelect = "none";

  const move = ev => {
    const w = Math.max(min, Math.min(max, quant(startW + (startX - ev.clientX))));
    if (w !== Math.round(startW)) moved = true;
    state.colWidths[key] = w;
    // Kopf + alle Zeilen dieser Spalte live nachziehen
    document.querySelectorAll(sel).forEach(el => { el.style.width = Math.round(w * 100) / 100 + "px"; });
  };

  // Der click-Event kommt NACH pointerup. Wurde gezogen, wird er abgefangen, damit
  // die Spalte nicht versehentlich sortiert wird.
  const blockClick = ev => {
    if (moved) { ev.stopImmediatePropagation(); ev.preventDefault(); }
  };
  document.addEventListener("click", blockClick, true);

  let ended = false;
  const end = () => {
    if (ended) return; ended = true;
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerup", end);
    document.removeEventListener("pointercancel", end);
    window.removeEventListener("blur", end);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    grip.classList.remove("resizing");
    if (moved) save();
    setTimeout(() => document.removeEventListener("click", blockClick, true), 0);
  };
  document.addEventListener("pointermove", move);
  document.addEventListener("pointerup", end);
  document.addEventListener("pointercancel", end);
  window.addEventListener("blur", end); // Tab-Wechsel waehrend des Drags
}

function openLabelDialog() {
  $("#newLabelInput").value = "";
  selectLabelColor("#2563eb");
  renderLabelList();
  $("#labelDialog").showModal();
  $("#newLabelInput").focus();
}
$("#labelAddBtn").addEventListener("click", () => {
  const input = $("#newLabelInput");
  const name = input.value.trim();
  if (!name) { input.focus(); return; }
  if (state.labels.some(l => l.name.toLowerCase() === name.toLowerCase())) {
    input.classList.add("invalid");
    setTimeout(() => input.classList.remove("invalid"), 500);
    input.focus();
    return;
  }
  state.labels.push({ id: uid(), name, color: newLabelColor });
  save(); render(); renderLabelList();
  input.value = "";
  input.focus();
});
$("#newLabelInput").addEventListener("keydown", e => {
  if (e.key === "Enter") { e.preventDefault(); $("#labelAddBtn").click(); }
});
$("#labelClose").addEventListener("click", () => $("#labelDialog").close());

// Label-Filter-Optionen bei jedem Render neu füllen
const _origRender = render;
render = function () {
  const sel = $("#labelFilter");
  if (sel) {
    const cur = sel.value;
    sel.innerHTML = '<option value="all">Alle Labels</option>' +
      state.labels.map(l => `<option value="${l.id}">${l.name}</option>`).join("");
    sel.value = state.labelFilter || "all";
    if (![...sel.options].some(o => o.value === cur)) sel.value = "all";
  }
  _origRender();
};

// ---------- Eigene Dropdowns im App-Stil ----------
// Native <select>-Popups werden vom OS gerendert (koennen per CSS nicht gefaerbt)
// => eigener Wrapper: verstecktes natives Select bleibt Wertetraeger + Events,
// Sichtbares ist ein App-Button + App-Popup.
function styleSelect(sel) {
  if (sel.dataset.styled) return;
  sel.dataset.styled = "1";
  sel.classList.add("native-hidden");

  const wrap = document.createElement("div");
  wrap.className = "sel-wrap";
  sel.parentNode.insertBefore(wrap, sel);
  wrap.appendChild(sel);

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "sel-btn";
  if (sel.classList.contains("mini-select")) btn.classList.add("mini");
  if (sel.classList.contains("td-select")) btn.classList.add("td");
  if (sel.title) btn.title = sel.title;
  const label = document.createElement("span");
  label.className = "sel-label";
  const chev = document.createElement("span");
  chev.className = "sel-chev";
  chev.textContent = "\u2304";
  btn.append(label, chev);

  const pop = document.createElement("div");
  pop.className = "sel-pop";
  pop.style.display = "none";
  wrap.append(btn, pop);

  function sync() {
    const o = sel.options[sel.selectedIndex];
    label.textContent = o ? o.textContent.trim() : "";
  }
  function close() {
    pop.style.display = "none";
    chev.classList.remove("open");
    document.removeEventListener("click", onDocClick, true);
  }
  function onDocClick(e) { if (!wrap.contains(e.target)) close(); }
  function open() {
    pop.innerHTML = "";
    Array.from(sel.options).forEach(o => {
      const item = document.createElement("div");
      item.className = "sel-item" + (o.selected ? " selected" : "");
      item.textContent = o.textContent.trim();
      item.onclick = e => {
        e.stopPropagation();
        sel.value = o.value;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        sync(); close();
      };
      pop.appendChild(item);
    });
    // Beim Label-Filter: zusaetzlich „＋ Label anlegen“ als eigenen Eintrag
    if (sel.id === "labelFilter") {
      const sep = document.createElement("div");
      sep.className = "sel-sep";
      pop.appendChild(sep);
      const item = document.createElement("div");
      item.className = "sel-item sel-add";
      item.textContent = "＋ Label anlegen…";
      item.onclick = e => {
        e.stopPropagation();
        close();
        openLabelDialog();
      };
      pop.appendChild(item);
    }
    pop.style.display = "block";
    chev.classList.add("open");
    // Nach oben oeffnen, wenn unten zu wenig Platz
    const r = wrap.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom;
    pop.classList.toggle("up", spaceBelow < 240 && r.top > 120);
    document.addEventListener("click", onDocClick, true);
  }
  btn.addEventListener("click", e => {
    e.stopPropagation();
    if (pop.style.display === "block") close(); else open();
  });
  sel.addEventListener("change", sync);
  // Value-Aenderungen aus JS (z. B. renderRepeatUI) in die Styleschaltflaeche spiegeln
  sel._syncStyled = sync;
  sync();
}
function initStyledSelects() {
  document.querySelectorAll("select").forEach(styleSelect);
}

// ---------- Init ----------
function startApp(persistedJson) {
  initState(persistedJson);
  initStyledSelects();
  render();
  startReminderScheduler();
}

// Die App startet IMMER sofort (localStorage/Seed). Unter Tauri wird der
// Zustand anschliessend async aus SQLite nachgeladen.
// Race-Schutz: Bis der SQLite-State da ist, blockiert ein leichtes Overlay
// die Bedienung – so kann ein Nutzer-Edit nicht mehr vom spaeteren
// initState() ueberschrieben werden. Ein hängender IPC blockiert nie ewig
// (v0.8.3-Lektion): nach 1,5 s verschwindet das Overlay und die App bleibt
// voll bedienbar; der spaetestens eintreffende State wird dann angewendet.
function bootApp() {
  startApp(null);
  if (!window.todoBackendLoad) return;
  const veil = document.createElement("div");
  veil.id = "todo-boot-veil";
  veil.style.cssText = "position:fixed;inset:0;z-index:99998;display:flex;align-items:center;justify-content:center;" +
    "background:var(--bg,#f4f4f5);opacity:.94;font:14px system-ui;color:var(--text-dim,#71717a)";
  veil.textContent = "Lade gespeicherte Daten…";
  document.body.appendChild(veil);
  const drop = () => veil.remove();
  setTimeout(drop, 1500);
  window.todoBackendLoad(function (json) {
    drop();
    initState(json);
    render();
  });
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootApp);
} else {
  bootApp();
}
