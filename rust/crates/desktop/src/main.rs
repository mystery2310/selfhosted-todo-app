//! todo-desktop – native Rust-GUI (egui/eframe) für die Self-Hosted ToDo App.
//! Datenbankebene kommt aus todo-core (SQLite), dieselbe Logik später im Server.

use eframe::egui;
use todo_core::{self as c, Label, List, Repeat, Task};

// ---------- UI-Zustand ----------

#[derive(PartialEq)]
enum View {
    All,
    Today,
    Planned,
    Overdue,
    Inbox,
    List(String),
}

#[derive(Clone, Copy, PartialEq)]
enum StatusFilter {
    Open,
    All,
    Done,
}

enum DialogCmd {
    None,
    Save,
    Delete,
}

struct App {
    store: c::Store,
    db_path: String,
    dark: bool,

    view: View,
    search: String,
    status: StatusFilter,
    label_filter: Option<String>,

    new_title: String,
    adding_list: bool,
    new_list_name: String,

    /// Cache für Listen/Labels (pro Frame neu geladen)
    lists: Vec<List>,
    labels: Vec<Label>,

    /// Offener Aufgaben-Editor (eigene Kopie, wird bei „Speichern" persistiert)
    editing: Option<Task>,
}

fn db_path() -> String {
    if let Ok(p) = std::env::var("TODO_DB") {
        return p;
    }
    let home = std::env::var("HOME").unwrap_or_else(|_| ".".to_string());
    format!("{home}/.local/share/todo-rust/tasks.sqlite")
}

fn hex_color(s: &str, fallback: egui::Color32) -> egui::Color32 {
    egui::Color32::from_hex(s).unwrap_or(fallback)
}

fn prio_color(p: i32) -> egui::Color32 {
    match p {
        2 => egui::Color32::from_rgb(0xdc, 0x26, 0x26),
        1 => egui::Color32::from_rgb(0xf5, 0x9e, 0x0b),
        _ => egui::Color32::GRAY,
    }
}

fn prio_label(p: i32) -> &'static str {
    match p {
        2 => "Dringend",
        1 => "Wichtig",
        _ => "Normal",
    }
}

impl App {
    fn new(_cc: &eframe::CreationContext<'_>) -> Self {
        let path = db_path();
        if let Some(parent) = std::path::Path::new(&path).parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let store = c::Store::open(&path).expect("SQLite konnte nicht geöffnet werden");
        if store.is_empty().unwrap_or(true) {
            let _ = store.seed();
        }
        let mut app = Self {
            store,
            db_path: path,
            dark: true,
            view: View::All,
            search: String::new(),
            status: StatusFilter::Open,
            label_filter: None,
            new_title: String::new(),
            adding_list: false,
            new_list_name: String::new(),
            lists: vec![],
            labels: vec![],
            editing: None,
        };
        app.reload();
        app
    }

    fn reload(&mut self) {
        self.lists = self.store.lists().unwrap_or_default();
        self.labels = self.store.labels().unwrap_or_default();
    }

    /// Filtert & sortiert Aufgaben wie im Prototyp (view, label, suche, status)
    fn filtered(&self) -> Vec<Task> {
        let today = c::date_to_str(c::today());
        let q = self.search.to_lowercase();
        let mut tasks: Vec<Task> = self
            .store
            .all_tasks()
            .unwrap_or_default()
            .into_iter()
            .filter(|t| match &self.view {
                View::All => true,
                View::Today => t.due.as_deref() == Some(&today),
                View::Planned => t.due.as_deref().map(|d| d >= today.as_str()).unwrap_or(false),
                View::Overdue => t
                    .due
                    .as_deref()
                    .map(|d| d < today.as_str())
                    .unwrap_or(false),
                View::Inbox => t.list_id.is_none(),
                View::List(id) => t.list_id.as_deref() == Some(id.as_str()),
            })
            .filter(|t| match self.label_filter {
                Some(ref lb) => t.labels.contains(lb),
                None => true,
            })
            .filter(|t| {
                if q.is_empty() {
                    true
                } else {
                    t.title.to_lowercase().contains(&q)
                        || t.description.to_lowercase().contains(&q)
                }
            })
            .filter(|t| match self.status {
                StatusFilter::Open => !t.done,
                StatusFilter::All => true,
                StatusFilter::Done => t.done,
            })
            .collect();
        tasks.sort_by(|a, b| a.done.cmp(&b.done).then(a.ord.partial_cmp(&b.ord).unwrap_or(std::cmp::Ordering::Equal)));
        tasks
    }

    fn view_is(&self, v: &View) -> bool {
        match (&self.view, v) {
            (View::All, View::All) => true,
            (View::Today, View::Today) => true,
            (View::Planned, View::Planned) => true,
            (View::Overdue, View::Overdue) => true,
            (View::Inbox, View::Inbox) => true,
            (View::List(a), View::List(b)) => a == b,
            _ => false,
        }
    }

    fn view_title(&self) -> String {
        match &self.view {
            View::All => "🗂️ Alle Aufgaben".into(),
            View::Today => "📅 Heute".into(),
            View::Planned => "🗓️ Geplant".into(),
            View::Overdue => "⏰ Überfällig".into(),
            View::Inbox => "📥 Posteingang".into(),
            View::List(id) => self
                .lists
                .iter()
                .find(|l| &l.id == id)
                .map(|l| format!("{} {}", l.symbol, l.name))
                .unwrap_or_else(|| "Liste".into()),
        }
    }
}

impl eframe::App for App {
    // eframe >= 0.38: das App-Trait bekommt direkt das root-Ui.
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        let ctx = ui.ctx().clone();
        ctx.set_visuals(if self.dark {
            egui::Visuals::dark()
        } else {
            egui::Visuals::light()
        });

        egui::Panel::left("sidebar")
            .resizable(true)
            .default_size(230.0)
            .show(ui, |ui| self.sidebar(ui));
        egui::CentralPanel::default().show(ui, |ui| self.content(ui));

        self.dialog(&ctx);
    }
}

impl App {
    fn sidebar(&mut self, ui: &mut egui::Ui) {
        ui.heading("📌 ToDo");
        ui.separator();

        ui.strong("Ansichten");
        if ui.selectable_label(self.view_is(&View::All), "🗂️  Alle Aufgaben").clicked() {
            self.view = View::All;
        }
        if ui.selectable_label(self.view_is(&View::Today), "📅  Heute").clicked() {
            self.view = View::Today;
        }
        if ui.selectable_label(self.view_is(&View::Planned), "🗓️  Geplant").clicked() {
            self.view = View::Planned;
        }
        if ui.selectable_label(self.view_is(&View::Overdue), "⏰  Überfällig").clicked() {
            self.view = View::Overdue;
        }
        if ui.selectable_label(self.view_is(&View::Inbox), "📥  Posteingang").clicked() {
            self.view = View::Inbox;
        }

        ui.add_space(8.0);
        ui.strong("Listen");
        let lists = self.lists.clone();
        for l in &lists {
            let selected = self.view_is(&View::List(l.id.clone()));
            let name = format!("{}  {}", l.symbol, l.name);
            let id = l.id.clone();
            let color = hex_color(&l.color, egui::Color32::PURPLE);
            ui.horizontal(|ui| {
                ui.colored_label(color, "●");
                if ui.selectable_label(selected, name).clicked() {
                    self.view = View::List(id);
                }
            });
        }
        if self.adding_list {
            let resp = ui.add(
                egui::TextEdit::singleline(&mut self.new_list_name).hint_text("Name + Enter"),
            );
            if resp.has_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)) {
                let name = std::mem::take(&mut self.new_list_name);
                if !name.trim().is_empty() {
                    let _ = self.store.add_list(name.trim(), "#7c3aed", "∅");
                    self.reload();
                }
                self.adding_list = false;
            }
        } else if ui.small_button("＋ Neue Liste").clicked() {
            self.adding_list = true;
        }

        if !self.labels.is_empty() {
            ui.add_space(8.0);
            ui.strong("Labels");
            let labels = self.labels.clone();
            for l in &labels {
                let active = self.label_filter.as_deref() == Some(l.id.as_str());
                let (name, id, color) = (l.name.clone(), l.id.clone(), l.color.clone());
                ui.horizontal(|ui| {
                    ui.colored_label(hex_color(&color, egui::Color32::GREEN), "●");
                    if ui.selectable_label(active, name).clicked() {
                        self.label_filter = if active { None } else { Some(id) };
                    }
                });
            }
        }

        ui.with_layout(egui::Layout::bottom_up(egui::Align::LEFT), |ui| {
            ui.separator();
            ui.checkbox(&mut self.dark, "🌙 Dark Mode");
            ui.weak(format!("DB: {}", self.db_path));
        });
    }

    fn content(&mut self, ui: &mut egui::Ui) {
        // Kopfzeile: Titel + Suche + Statusfilter
        ui.horizontal(|ui| {
            ui.heading(self.view_title());
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                ui.add(
                    egui::TextEdit::singleline(&mut self.search)
                        .hint_text("🔍 Suchen…")
                        .desired_width(200.0),
                );
                let cur = match self.status {
                    StatusFilter::Open => "Offen",
                    StatusFilter::All => "Alle",
                    StatusFilter::Done => "Erledigt",
                };
                egui::ComboBox::from_id_salt("status")
                    .selected_text(cur)
                    .show_ui(ui, |ui| {
                        ui.selectable_value(&mut self.status, StatusFilter::Open, "Offen");
                        ui.selectable_value(&mut self.status, StatusFilter::All, "Alle");
                        ui.selectable_value(&mut self.status, StatusFilter::Done, "Erledigt");
                    });
            });
        });
        ui.separator();

        // Quick-Add
        let resp = ui.add(
            egui::TextEdit::singleline(&mut self.new_title)
                .hint_text("＋ Neue Aufgabe hinzufügen… (Enter)")
                .desired_width(f32::INFINITY),
        );
        if resp.has_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)) {
            let title = std::mem::take(&mut self.new_title);
            if !title.trim().is_empty() {
                let list = match &self.view {
                    View::List(id) => Some(id.clone()),
                    _ => None,
                };
                let _ = self.store.add_task(title.trim(), list.as_deref());
                self.reload();
            }
        }
        ui.add_space(6.0);
        ui.separator();

        // Aufgabenliste
        egui::ScrollArea::vertical().show(ui, |ui| {
            let tasks = self.filtered();
            if tasks.is_empty() {
                ui.add_space(20.0);
                ui.weak("(keine Aufgaben in dieser Ansicht)");
                return;
            }
            for t in tasks {
                self.task_row(ui, &t);
                ui.separator();
            }
        });
    }

    fn task_row(&mut self, ui: &mut egui::Ui, t: &Task) {
        // Vorab klonen, damit das UI-Closure &mut self frei nutzen kann
        let list_info: Option<(String, egui::Color32)> = t
            .list_id
            .as_ref()
            .and_then(|id| self.lists.iter().find(|l| l.id == *id))
            .map(|l| (l.name.clone(), hex_color(&l.color, egui::Color32::BLUE)));
        let labels = self.labels.clone();

        ui.horizontal(|ui| {
            let mut done = t.done;
            if ui.checkbox(&mut done, "").changed() {
                let _ = self.store.toggle(&t.id);
                self.reload();
            }

            // Prio-Punkt
            ui.colored_label(prio_color(t.priority), "●");

            // Titel (Klick => Editor)
            let title = egui::RichText::new(&t.title);
            let title = if t.done { title.strikethrough() } else { title };
            if ui.button(title).clicked() {
                self.editing = Some(t.clone());
            }

            // Labels
            for lid in &t.labels {
                if let Some(l) = labels.iter().find(|l| &l.id == lid) {
                    ui.colored_label(
                        hex_color(&l.color, egui::Color32::GREEN),
                        format!("● {}", l.name),
                    );
                }
            }
            if let Some(rep) = &t.repeat {
                ui.weak(format!("↻ {}", rep.label()));
            }

            // Rechts: Fälligkeit + Liste
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                if let Some((name, color)) = &list_info {
                    ui.colored_label(*color, name.clone());
                }
                if let Some(due) = &t.due {
                    let overdue = c::parse_date(due)
                        .map(|d| d < c::today())
                        .unwrap_or(false)
                        && !t.done;
                    ui.colored_label(
                        if overdue {
                            egui::Color32::from_rgb(0xdc, 0x26, 0x26)
                        } else {
                            ui.style().visuals.weak_text_color()
                        },
                        format!("📅 {}", c::human_due(t)),
                    );
                }
            });
        });
    }

    fn dialog(&mut self, ctx: &egui::Context) {
        let lists = self.lists.clone();
        let labels = self.labels.clone();

        let cmd = if let Some(edit) = self.editing.as_mut() {
            let mut cmd = DialogCmd::None;
            egui::Window::new("Aufgabe bearbeiten")
                .collapsible(false)
                .resizable(true)
                .default_size([520.0, 620.0])
                .show(ctx, |ui| {
                    ui.add(
                        egui::TextEdit::singleline(&mut edit.title)
                            .hint_text("Titel")
                            .desired_width(f32::INFINITY),
                    );
                    ui.add_space(6.0);
                    ui.label(egui::RichText::new("Beschreibung").weak());
                    ui.add(
                        egui::TextEdit::multiline(&mut edit.description)
                            .desired_rows(4)
                            .desired_width(f32::INFINITY),
                    );
                    ui.add_space(8.0);

                    // Fälligkeit
                    ui.horizontal(|ui| {
                        ui.label("Fällig:");
                        let mut due = edit.due.clone().unwrap_or_default();
                        if ui
                            .add(
                                egui::TextEdit::singleline(&mut due)
                                    .hint_text("JJJJ-MM-TT")
                                    .desired_width(110.0),
                            )
                            .changed()
                        {
                            edit.due = if due.trim().is_empty() {
                                None
                            } else {
                                Some(due.trim().to_string())
                            };
                        }
                        if ui.button("Heute").clicked() {
                            edit.due = Some(c::date_to_str(c::today()));
                        }
                        if ui.button("Morgen").clicked() {
                            edit.due = Some(c::add_days(1));
                        }
                        if ui.button("+1 Woche").clicked() {
                            edit.due = Some(c::add_days(7));
                        }
                        if ui.button("Kein Datum").clicked() {
                            edit.due = None;
                        }
                    });
                    ui.horizontal(|ui| {
                        ui.label("Uhrzeit:");
                        let mut time = edit.time.clone().unwrap_or_default();
                        if ui
                            .add(
                                egui::TextEdit::singleline(&mut time)
                                    .hint_text("HH:MM")
                                    .desired_width(80.0),
                            )
                            .changed()
                        {
                            edit.time = if time.trim().is_empty() {
                                None
                            } else {
                                Some(time.trim().to_string())
                            };
                        }
                    });
                    ui.add_space(6.0);

                    // Priorität
                    egui::ComboBox::from_id_salt("prio")
                        .selected_text(prio_label(edit.priority))
                        .show_ui(ui, |ui| {
                            ui.selectable_value(&mut edit.priority, 0, "Normal");
                            ui.selectable_value(&mut edit.priority, 1, "Wichtig");
                            ui.selectable_value(&mut edit.priority, 2, "Dringend");
                        });

                    // Liste
                    let cur_list = edit
                        .list_id
                        .as_ref()
                        .and_then(|id| lists.iter().find(|l| l.id == *id))
                        .map(|l| l.name.clone())
                        .unwrap_or_else(|| "Posteingang".to_string());
                    egui::ComboBox::from_id_salt("list")
                        .selected_text(cur_list)
                        .show_ui(ui, |ui| {
                            if ui
                                .selectable_value(
                                    &mut edit.list_id,
                                    None,
                                    "📥 Posteingang",
                                )
                                .clicked()
                            {}
                            for l in &lists {
                                if ui
                                    .selectable_value(&mut edit.list_id, Some(l.id.clone()), l.name.clone())
                                    .clicked()
                                {}
                            }
                        });

                    // Labels
                    ui.horizontal_wrapped(|ui| {
                        ui.label("Labels:");
                        for l in &labels {
                            let mut on = edit.labels.contains(&l.id);
                            if ui.checkbox(&mut on, "").changed() {
                                if on {
                                    edit.labels.push(l.id.clone());
                                } else {
                                    edit.labels.retain(|x| x != &l.id);
                                }
                            }
                            ui.colored_label(
                                hex_color(&l.color, egui::Color32::GREEN),
                                format!(" {}  ", l.name),
                            );
                        }
                    });

                    // Wiederholung
                    let cur_rep = match &edit.repeat {
                        None => "Nie".to_string(),
                        Some(r) => format!("↻ {}", r.label()),
                    };
                    let opts = [
                        ("Nie", None),
                        ("Täglich", Some(Repeat::daily(1))),
                        ("Wöchentlich", Some(Repeat::weekly(1))),
                        ("Monatlich", Some(Repeat::monthly(1))),
                        ("Alle 2 Tage", Some(Repeat::daily(2))),
                        ("Alle 2 Wochen", Some(Repeat::weekly(2))),
                    ];
                    let cur_label = opts
                        .iter()
                        .find(|(_, rep)| match rep {
                            None => edit.repeat.is_none(),
                            Some(r) => edit.repeat.as_ref() == Some(r),
                        })
                        .map(|(l, _)| l.to_string())
                        .unwrap_or_else(|| cur_rep.clone());
                    egui::ComboBox::from_id_salt("repeat")
                        .selected_text(cur_label)
                        .show_ui(ui, |ui| {
                            for (label, rep) in &opts {
                                if ui
                                    .selectable_value(&mut edit.repeat, rep.clone(), *label)
                                    .clicked()
                                {}
                            }
                        });

                    ui.add_space(10.0);
                    ui.separator();
                    ui.horizontal(|ui| {
                        if ui.button("💾 Speichern").clicked() {
                            cmd = DialogCmd::Save;
                        }
                        if ui.button("🗑 Löschen").clicked() {
                            cmd = DialogCmd::Delete;
                        }
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            if ui.button("Schließen").clicked() {
                                cmd = DialogCmd::None;
                            }
                        });
                    });
                });
            cmd
        } else {
            DialogCmd::None
        };

        match cmd {
            DialogCmd::Save => {
                if let Some(t) = self.editing.take() {
                    let _ = self.store.save_task(&t);
                    self.reload();
                }
            }
            DialogCmd::Delete => {
                if let Some(t) = self.editing.take() {
                    let _ = self.store.delete_task(&t.id);
                    self.reload();
                }
            }
            DialogCmd::None => {}
        }
    }
}

fn main() -> eframe::Result {
    eframe::run_native(
        "Self-Hosted ToDo (Rust)",
        eframe::NativeOptions::default(),
        Box::new(|cc| Ok(Box::new(App::new(cc)))),
    )
}
