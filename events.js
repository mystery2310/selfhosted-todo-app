// ---------- Lists ----------
function deleteList(id) {
  if (!confirm("Liste löschen? Die Aufgaben darin bleiben erhalten (ohne Liste).")) return;
  state.lists = state.lists.filter(l => l.id !== id);
  state.tasks.forEach(t => { if (t.listId === id) t.listId = null; });
  if (state.view === id) state.view = "all";
  save(); render();
}

// ---------- Add form ----------
$("#addForm").addEventListener("submit", e => {
  e.preventDefault();
  const title = $("#newTitle").value.trim();
  if (!title) return;
  const maxOrder = Math.max(-1, ...state.tasks.map(t => t.order ?? 0));
  state.tasks.push({
    id: uid(),
    title,
    desc: $("#newDesc").value.trim(),
    listId: state.view.startsWith("l") && state.lists.find(l => l.id === state.view) ? state.view : null,
    due: $("#newDue").value || (state.mode === "calendar" ? state.calAnchor : null),
    priority: parseInt($("#newPriority").value, 10) || 0,
    done: false,
    order: maxOrder + 1,
  });
  save();
  $("#newTitle").value = ""; $("#newDue").value = ""; $("#newDesc").value = "";
  render();
  $("#newTitle").focus();
});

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
  sel.innerHTML = '<option value="">— Keine Liste —</option>' +
    state.lists.map(l => `<option value="${l.id}" ${task.listId === l.id ? "selected" : ""}>${l.name}</option>`).join("");
  $("#editDialog").showModal();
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
  state.tasks = state.tasks.filter(t => t.id !== editingId);
  save(); $("#editDialog").close(); render();
};

// ---------- New list dialog ----------
$("#newListBtn").onclick = () => { $("#listNameInput").value = ""; $("#listDialog").showModal(); };
$("#listSave").onclick = () => {
  const name = $("#listNameInput").value.trim();
  if (!name) return;
  state.lists.push({ id: uid(), name });
  save(); $("#listDialog").close(); render();
};
$("#listCancel").onclick = () => $("#listDialog").close();

// ---------- Nav / filter / search ----------
document.querySelectorAll("[data-view]").forEach(b => {
  b.onclick = () => { state.view = b.dataset.view; state.mode = "list"; save(); render(); };
});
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
