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

$("#newTitle").addEventListener("input", e => renderQuickHints(e.target.value));

$("#addForm").addEventListener("submit", e => {
  e.preventDefault();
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
    priority: parsed.priority !== null ? parsed.priority : prioFromField,
    labels: parsed.labels || [],
    subtasks: [],
    done: false,
    order: maxOrder + 1,
  });
  save();
  $("#newTitle").value = ""; $("#newDue").value = ""; $("#newDesc").value = "";
  $("#newPriority").value = "0";
  $("#quickHints").style.display = "none";
  render();
  $("#newTitle").focus();
});

// ---------- Überfällig: alle auf heute verschieben ----------
$("#rescheduleAllBtn").onclick = async () => {
  if (!await askConfirm("Alle auf heute verschieben?", "Alle überfälligen Aufgaben bekommen das Datum heute.", "Verschieben")) return;
  state.tasks.forEach(t => { if (!t.done && t.due && t.due < todayStr()) t.due = todayStr(); });
  save(); render();
};

// ---------- Task-Details (Todoist-Optik, Änderungen werden sofort gespeichert) ----------
function openEdit(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return;
  editingId = id;
  const ln = state.lists.find(l => l.id === task.listId);
  $("#tdProj").textContent = ln ? "# " + ln.name : "Ohne Projekt";
  $("#editTitle").value = task.title;
  $("#editDesc").value = task.desc || "";
  $("#editDue").value = task.due || "";
  $("#editPriority").value = String(task.priority);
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

// Titel / Notiz: bei Enter oder Blur speichern
$("#editTitle").addEventListener("change", e => {
  const t = openTask(); if (!t) return;
  t.title = e.target.value.trim() || t.title;
  e.target.value = t.title;
  save(); render();
});
$("#editTitle").addEventListener("keydown", e => {
  if (e.key === "Enter") { e.preventDefault(); e.target.blur(); }
});
$("#editDesc").addEventListener("change", e => {
  const t = openTask(); if (!t) return;
  t.desc = e.target.value.trim(); save(); render();
});
$("#editDue").addEventListener("change", e => {
  const t = openTask(); if (!t) return;
  t.due = e.target.value || null; save(); render();
});
$("#editPriority").addEventListener("change", e => {
  const t = openTask(); if (!t) return;
  t.priority = parseInt(e.target.value, 10); save(); render();
});
$("#editList").addEventListener("change", e => {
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
      task.labels = task.labels || [];
      const i = task.labels.indexOf(lb.id);
      if (i >= 0) task.labels.splice(i, 1); else task.labels.push(lb.id);
      save(); render(); renderLabelPicker(task);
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

// ---------- Neues/bearbeitetes Projekt Dialog ----------
let editingListId = null;

function openListDialog(id) {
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
  $("#listDialog").showModal();
}

$("#newListBtn").onclick = () => openListDialog(null);
$("#colorPicker").addEventListener("click", e => {
  const s = e.target.closest(".color-swatch");
  if (!s) return;
  document.querySelectorAll("#colorPicker .color-swatch").forEach(x => x.classList.remove("selected"));
  s.classList.add("selected");
});
$("#listSave").onclick = () => {
  const name = $("#listNameInput").value.trim();
  if (!name) return;
  const sel = document.querySelector("#colorPicker .color-swatch.selected");
  const color = sel ? sel.dataset.color : "#64748b";
  if (editingListId) {
    const p = state.lists.find(x => x.id === editingListId);
    if (p) { p.name = name; p.color = color; }
  } else {
    state.lists.push({ id: uid(), name, color });
  }
  editingListId = null;
  save(); $("#listDialog").close(); render();
};
$("#listCancel").onclick = () => $("#listDialog").close();

// ---------- Nav / filter / search ----------
document.querySelectorAll("[data-view]").forEach(b => {
  b.onclick = () => { state.view = b.dataset.view; state.mode = "list"; save(); render(); };
});

// Sanitize: alter State mit unbekanntem View → zurück zu „all“
if (!["all", "today", "overdue", "inbox", "upcoming"].includes(state.view) &&
    !state.lists.some(l => l.id === state.view)) {
  state.view = "all";
}
document.querySelectorAll("[data-filter]").forEach(b => {
  b.onclick = () => { state.filter = b.dataset.filter; render(); };
});
$("#searchInput").addEventListener("input", e => { searchQuery = e.target.value.trim(); render(); });

// ---------- Theme ----------
const themeBtn = $("#themeBtn");
function applyTheme(t) {
  document.body.dataset.theme = t;
  themeBtn.textContent = t === "dark" ? "◑" : "◐";
  localStorage.setItem("todo-theme", t);
}
themeBtn.onclick = () => applyTheme(document.body.dataset.theme === "dark" ? "light" : "dark");
applyTheme(localStorage.getItem("todo-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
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
$("#prioFilter")?.addEventListener("change", e => { state.prioFilter = e.target.value; save(); render(); });
$("#labelFilter")?.addEventListener("change", e => { state.labelFilter = e.target.value; save(); render(); });
$("#sortSelect")?.addEventListener("change", e => { state.sort = e.target.value; save(); render(); });

// ---------- Labels verwalten ----------
$("#newLabelBtn")?.addEventListener("click", () => {
  $("#newLabelInput").value = "";
  $("#labelAddBtn").textContent = "Hinzufügen";
  $("#labelDialog").showModal();
  $("#newLabelInput").focus();
});
$("#labelAddBtn").addEventListener("click", () => {
  const name = $("#newLabelInput").value.trim();
  if (!name) return;
  const colors = ["#dc2626", "#d97706", "#16a34a", "#2563eb", "#7c3aed", "#db2777"];
  const color = colors[state.labels.length % colors.length];
  state.labels.push({ id: uid(), name, color });
  save(); render();
  $("#newLabelInput").value = "";
  $("#newLabelInput").focus();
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

// ---------- Init ----------
render();
