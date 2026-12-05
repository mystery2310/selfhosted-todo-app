// ---------- Projekte ----------
function deleteList(id) {
  if (!confirm("Projekt löschen? Die Aufgaben darin bleiben erhalten (ohne Projekt).")) return;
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
    priority: parsed.priority !== null ? parsed.priority : prioFromField,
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
$("#rescheduleAllBtn").onclick = () => {
  if (!confirm("Alle überfälligen Aufgaben auf heute verschieben?")) return;
  state.tasks.forEach(t => { if (!t.done && t.due && t.due < todayStr()) t.due = todayStr(); });
  save(); render();
};

// ---------- Edit dialog ----------
function openEdit(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return;
  editingId = id;
  $("#editTitle").value = task.title;
  $("#editDesc").value = task.desc || "";
  $("#editDue").value = task.due || "";
  $("#editPriority").value = String(task.priority);
  const sel = $("#editList");
  sel.innerHTML = '<option value="">— Ohne Projekt —</option>' +
    state.lists.map(l => `<option value="${l.id}" ${task.listId === l.id ? "selected" : ""}>${l.name}</option>`).join("");
  $("#editDialog").showModal();
  $("#editTitle").focus();
  $("#editTitle").select();
}
$("#editSave").onclick = () => {
  const task = state.tasks.find(t => t.id === editingId);
  if (task) {
    task.title = $("#editTitle").value.trim() || task.title;
    task.desc = $("#editDesc").value.trim();
    task.due = $("#editDue").value || null;
    task.priority = parseInt($("#editPriority").value, 10);
    task.listId = $("#editList").value || null;
    save(); render();
  }
  $("#editDialog").close();
};
$("#editCancel").onclick = () => $("#editDialog").close();
$("#editDelete").onclick = () => {
  if (!confirm("Aufgabe wirklich löschen?")) return;
  state.tasks = state.tasks.filter(t => t.id !== editingId);
  save(); $("#editDialog").close(); render();
};

// Enter = Speichern (außer im Notiz-Feld), Quick-Datum-Buttons
$("#editDialog").addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.tagName !== "TEXTAREA") {
    e.preventDefault();
    $("#editSave").click();
  }
});
$("#dueQuick").addEventListener("click", e => {
  const b = e.target.closest("button[data-days]");
  if (!b) return;
  if (b.dataset.days === "clear") { $("#editDue").value = ""; return; }
  $("#editDue").value = fmtLocal(addDays(new Date(), parseInt(b.dataset.days, 10)));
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

// ---------- Modus & Kalender-Steuerung ----------
$("#modeListBtn").onclick = () => { state.mode = "list"; save(); render(); };
$("#modeCalBtn").onclick = () => { state.mode = "calendar"; save(); render(); };
$("#calWeekBtn").onclick = () => { state.calView = "week"; save(); render(); };
$("#calMonthBtn").onclick = () => { state.calView = "month"; save(); render(); };
$("#calAgendaBtn").onclick = () => { state.calView = "agenda"; save(); render(); };
$("#noDateBtn").onclick = () => { state.noDateOpen = !state.noDateOpen; save(); render(); };
$("#calPrev").onclick = () => shiftCal(-1);
$("#calNext").onclick = () => shiftCal(1);
$("#calToday").onclick = () => { state.calAnchor = todayStr(); save(); render(); };

// ---------- Init ----------
render();
