//! todo-desktop – native Rust-GUI (egui/eframe), UI-Nachbau des HTML-Prototyps.
//! Palette/Layout nach todo-app/app.css (Light+Dark), Zeilen à la Todoist,
//! Sidebar mit Zählern, Chip-Toolbar, Board-Ansicht.

use eframe::egui::{self, Color32, Pos2, RichText, Stroke, Vec2, Rect};
use todo_core::{self as c, Label, List, Repeat, Task};

// ---------- Design-Tokens (aus app.css :root / [data-theme=dark]) ----------

#[derive(Clone, Copy)]
struct Pal {
    bg: Color32,
    panel: Color32,
    border: Color32,
    text: Color32,
    dim: Color32,
    accent: Color32,
    accent_soft: Color32,
    danger: Color32,
    warn: Color32,
    green: Color32,
}

fn h(s: &str, fallback: Color32) -> Color32 {
    Color32::from_hex(s).unwrap_or(fallback)
}

fn pal(dark: bool) -> Pal {
    if dark {
        Pal {
            bg: h("#18181b", Color32::DARK_GRAY),
            panel: h("#212126", Color32::from_gray(33)),
            border: h("#333338", Color32::from_gray(51)),
            text: h("#f4f4f5", Color32::LIGHT_GRAY),
            dim: h("#a1a1aa", Color32::from_gray(161)),
            accent: h("#818cf8", Color32::from_rgb(129, 140, 248)),
            accent_soft: h("#2a2a45", Color32::from_rgb(42, 42, 69)),
            danger: h("#ef4444", Color32::RED),
            warn: h("#f59e0b", Color32::ORANGE),
            green: h("#10b981", Color32::GREEN),
        }
    } else {
        Pal {
            bg: h("#f4f4f5", Color32::LIGHT_GRAY),
            panel: h("#ffffff", Color32::WHITE),
            border: h("#e4e4e7", Color32::from_rgb(228, 228, 231)),
            text: h("#18181b", Color32::DARK_GRAY),
            dim: h("#71717a", Color32::from_gray(161)),
            accent: h("#4f46e5", Color32::from_rgb(79, 70, 229)),
            accent_soft: h("#eef2ff", Color32::from_rgb(238, 242, 255)),
            danger: h("#ef4444", Color32::RED),
            warn: h("#f59e0b", Color32::ORANGE),
            green: h("#10b981", Color32::GREEN),
        }
    }
}

fn visuals(p: &Pal, dark: bool) -> egui::Visuals {
    let mut v = if dark {
        egui::Visuals::dark()
    } else {
        egui::Visuals::light()
    };
    v.panel_fill = p.bg;
    v.faint_bg_color = p.bg;
    v.extreme_bg_color = p.border;
    v.window_fill = p.panel;
    v.window_stroke = Stroke::new(1.0, p.border);
    v.hyperlink_color = p.accent;
    v.error_fg_color = p.danger;
    v.warn_fg_color = p.warn;
    v.window_corner_radius = egui::epaint::CornerRadius::same(12);
    for w in [
        &mut v.widgets.noninteractive,
        &mut v.widgets.inactive,
        &mut v.widgets.hovered,
        &mut v.widgets.active,
    ] {
        w.corner_radius = egui::epaint::CornerRadius::same(8);
    }
    v.weak_text_color = Some(p.dim);
    v.selection.bg_fill = p.accent_soft;
    v.selection.stroke = Stroke::new(1.0, p.accent);
    v.widgets.noninteractive.bg_fill = p.panel;
    v.widgets.noninteractive.bg_stroke = Stroke::new(1.0, p.border);
    v.widgets.noninteractive.fg_stroke = Stroke::new(1.0, p.text);
    v.widgets.inactive.bg_fill = p.panel;
    v.widgets.inactive.bg_stroke = Stroke::new(1.0, p.border);
    v.widgets.inactive.fg_stroke = Stroke::new(1.0, p.text);
    v.widgets.hovered.bg_fill = p.accent_soft;
    v.widgets.hovered.fg_stroke = Stroke::new(1.0, p.text);
    v.widgets.active.bg_fill = p.accent_soft;
    v
}

// ---------- App-Zustand ----------

#[derive(PartialEq, Clone)]
enum View {
    All,
    Today,
    Planned,
    Overdue,
    Inbox,
    List(String),
}

#[derive(PartialEq, Clone, Copy)]
enum Mode {
    Liste,
    Board,
    Kalender,
}

#[derive(PartialEq, Clone, Copy)]
enum StatusFilter {
    All,
    Open,
    Done,
}

struct App {
    styles_init: bool,
    store: c::Store,
    db_path: String,
    dark: bool,

    view: View,
    mode: Mode,
    search: String,
    status: StatusFilter,
    prio_filter: Option<i32>,
    label_filter: Option<String>,

    adding_list: bool,
    new_list_name: String,

    /// Cache pro Frame
    lists: Vec<List>,
    labels: Vec<Label>,
    all_tasks: Vec<Task>,

    /// Editor-Dialog (eigene Kopie)
    editing: Option<Task>,
    /// Liste, die bei "Neue Aufgabe" aus der Board-Spalte vorausgefüllt wird
    pending_list: Option<String>,
}

fn db_path() -> String {
    if let Ok(p) = std::env::var("TODO_DB") {
        return p;
    }
    let home = std::env::var("HOME").unwrap_or_else(|_| ".".to_string());
    format!("{home}/.local/share/todo-rust/tasks.sqlite")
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
        Self {
            store,
            db_path: path,
            dark: true,
            view: View::All,
            mode: Mode::Liste,
            search: String::new(),
            status: StatusFilter::Open,
            prio_filter: None,
            label_filter: None,
            adding_list: false,
            new_list_name: String::new(),
            styles_init: false,
            lists: vec![],
            labels: vec![],
            all_tasks: vec![],
            editing: None,
            pending_list: None,
        }
    }

    fn reload(&mut self) {
        self.lists = self.store.lists().unwrap_or_default();
        self.labels = self.store.labels().unwrap_or_default();
        self.all_tasks = self.store.all_tasks().unwrap_or_default();
    }

    fn open_new_task(&mut self, list: Option<String>) {
        self.editing = Some(Task {
            id: String::new(), // leer => neu beim Speichern
            title: String::new(),
            description: String::new(),
            list_id: list.clone(),
            due: match &self.view {
                View::Today => Some(c::date_to_str(c::today())),
                _ => None,
            },
            time: None,
            priority: if matches!(self.view, View::Overdue) { 2 } else { 1 },
            done: false,
            ord: 0.0,
            created: c::date_to_str(c::today()),
            labels: vec![],
            subtasks: vec![],
            repeat: None,
        });
        self.pending_list = list;
    }

    fn save_new(&mut self, t: &Task) {
        let mut t = t.clone();
        if t.id.is_empty() {
            t.id = uuid::Uuid::new_v4().to_string();
            let max_ord = self.all_tasks.iter().map(|x| x.ord).fold(0.0, f64::max);
            t.ord = max_ord + 1.0;
        }
        let _ = self.store.save_task(&t);
        self.reload();
    }

    /// Gefilterte+sortierte Aufgaben (Prototyp-Logik)
    fn filtered(&self) -> Vec<Task> {
        let today = c::date_to_str(c::today());
        let q = self.search.to_lowercase();
        let mut tasks: Vec<Task> = self
            .all_tasks
            .iter()
            .filter(|t| match &self.view {
                View::All => true,
                View::Today => t.due.as_deref() == Some(today.as_str()),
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
                StatusFilter::All => true,
                StatusFilter::Open => !t.done,
                StatusFilter::Done => t.done,
            })
            .filter(|t| match self.prio_filter {
                Some(p) => t.priority == p,
                None => true,
            })
            .cloned()
            .collect();
        tasks.sort_by(|a, b| {
            a.done
                .cmp(&b.done)
                .then(b.priority.cmp(&a.priority))
                .then(a.ord.partial_cmp(&b.ord).unwrap_or(std::cmp::Ordering::Equal))
        });
        tasks
    }

    fn view_title(&self) -> String {
        match &self.view {
            View::All => "Alle Aufgaben".into(),
            View::Today => "Heute fällig".into(),
            View::Planned => "Geplant".into(),
            View::Overdue => "Überfällig".into(),
            View::Inbox => "Inbox".into(),
            View::List(id) => self
                .lists
                .iter()
                .find(|l| &l.id == id)
                .map(|l| l.name.clone())
                .unwrap_or_else(|| "Liste".into()),
        }
    }

    fn count_open(&self, pred: impl Fn(&Task) -> bool) -> i64 {
        self.all_tasks.iter().filter(|t| !t.done && pred(t)).count() as i64
    }
}

// ---------- Zeichen-Helfer ----------

/// Abgerundete Checkbox wie im Prototyp (.check): grau beim Hover,
/// abgehakt = Akzentgrund + weißes Häkchen.
fn checkbox(ui: &mut egui::Ui, p: &Pal, done: bool) -> bool {
    let (rect, resp) = ui.allocate_exact_size(Vec2::splat(18.0), egui::Sense::click());
    let painter = ui.painter();
    let hovered = resp.hovered();
    let (fill, border) = if done {
        (p.accent, p.accent)
    } else {
        (Color32::TRANSPARENT, p.dim)
    };
    painter.rect(rect, 6u8, fill, Stroke::new(1.5, border), egui::StrokeKind::Inside);
    // Häkchen: unsichtbar solange offen, grau bei Hover, weiß wenn erledigt
    let show = done || hovered;
    if show {
        let col = if done { Color32::WHITE } else { p.dim };
        let w = rect.width();
        let hgt = rect.height();
        let a = Pos2::new(rect.min.x + w * 0.26, rect.min.y + hgt * 0.52);
        let b = Pos2::new(rect.min.x + w * 0.44, rect.min.y + hgt * 0.70);
        let cc = Pos2::new(rect.min.x + w * 0.74, rect.min.y + hgt * 0.32);
        painter.line_segment([a, b], Stroke::new(2.0, col));
        painter.line_segment([b, cc], Stroke::new(2.0, col));
    }
    resp.clicked()
}

/// ⚑-Flagge als Prio-Icon (wie im Prototyp: orange=wichtig, rot=dringend)
fn prio_flag(ui: &mut egui::Ui, p: &Pal, prio: i32) {
    let color = match prio {
        2 => p.danger,
        1 => p.warn,
        _ => return,
    };
    let (rect, _) = ui.allocate_exact_size(Vec2::new(14.0, 16.0), egui::Sense::hover());
    let x = rect.min.x + 3.0;
    let top = rect.min.y + 2.0;
    let bot = rect.max.y - 2.0;
    // Stange
    ui.painter()
        .line_segment([Pos2::new(x, bot), Pos2::new(x, top)], Stroke::new(1.8, color));
    // Fahne (Dreieck)
    let tri = vec![
        Pos2::new(x + 0.8, top),
        Pos2::new(x + 9.0, top + 3.2),
        Pos2::new(x + 0.8, top + 6.4),
    ];
    ui.painter()
        .add(egui::Shape::convex_polygon(tri, color, Stroke::NONE));
}

/// ↻-Wiederholungs-Icon (Bogenpfeil) in app-Farbe
fn repeat_icon(ui: &mut egui::Ui, p: &Pal) {
    let (rect, _) = ui.allocate_exact_size(Vec2::splat(13.0), egui::Sense::hover());
    let ctr = rect.center();
    let r = 4.6;
    let pts: Vec<Pos2> = (0..=18)
        .map(|i| {
            let a = std::f32::consts::FRAC_PI_2 + i as f32 / 18.0 * std::f32::consts::PI * 1.45;
            Pos2::new(ctr.x + a.cos() * r, ctr.y + a.sin() * r)
        })
        .collect();
    for w in pts.windows(2) {
        ui.painter()
            .line_segment([w[0], w[1]], Stroke::new(1.4, p.dim));
    }
    let tip = pts[pts.len() - 2];
    let tip2 = *pts.last().unwrap();
    ui.painter()
        .line_segment([tip, tip2 + Vec2::new(-3.0, 0.5)], Stroke::new(1.4, p.dim));
    ui.painter()
        .line_segment([tip2, tip2 + Vec2::new(0.5, -3.0)], Stroke::new(1.4, p.dim));
}

/// Farbiger Punkt (Projekt/Label)
fn dot(ui: &mut egui::Ui, color: Color32) {
    let (rect, _) = ui.allocate_exact_size(Vec2::splat(9.0), egui::Sense::hover());
    ui.painter().circle_filled(rect.center(), 3.6, color);
}

/// Sidebar-Navigations-Button (hover/active wie .nav-btn, Zähler rechts)
fn nav_btn(
    ui: &mut egui::Ui,
    p: &Pal,
    label: &str,
    active: bool,
    count: Option<i64>,
) -> bool {
    let avail = ui.available_width();
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(avail, 30.0), egui::Sense::click());
    if active || resp.hovered() {
        ui.painter()
            .rect_filled(rect, 8u8, p.accent_soft);
    }
    let mut child = ui.new_child(egui::UiBuilder::new().max_rect(rect));
    child.horizontal(|ui| {
        ui.add_space(10.0);
        let color = if active { p.accent } else { p.text };
        let rt = if active {
            RichText::new(label).strong()
        } else {
            RichText::new(label)
        };
        ui.add(egui::Label::new(rt.color(color)).selectable(false));
        if let Some(n) = count {
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                ui.add_space(8.0);
                ui.add(
                    egui::Label::new(RichText::new(n.to_string()).size(12.0).color(p.dim))
                        .selectable(false),
                );
            });
        }
    });
    resp.clicked()
}

/// Chip wie in der Toolbar (.chip / .chip.active)
fn chip(ui: &mut egui::Ui, p: &Pal, label: &str, active: bool) -> bool {
    let text = if active {
        RichText::new(label).strong().color(Color32::WHITE)
    } else {
        RichText::new(label).color(p.text)
    };
    let btn = egui::Button::new(text)
        .fill(if active { p.accent } else { p.panel })
        .stroke(Stroke::new(1.0, if active { p.accent } else { p.border }))
        .corner_radius(8u8)
        .min_size(Vec2::new(0.0, 26.0));
    ui.add(btn).clicked()
}

impl eframe::App for App {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        let p = pal(self.dark);
        ui.ctx().set_visuals(visuals(&p, self.dark));

        if !self.styles_init {
            let mut st: egui::Style = (**ui.style()).clone();
            st.text_styles.insert(egui::TextStyle::Body, egui::FontId::proportional(13.5));
            st.text_styles.insert(egui::TextStyle::Button, egui::FontId::proportional(13.0));
            st.text_styles.insert(egui::TextStyle::Small, egui::FontId::proportional(11.5));
            st.text_styles.insert(egui::TextStyle::Heading, egui::FontId::proportional(19.0));
            ui.set_style(st);
            self.styles_init = true;
        }
        let ctx = ui.ctx().clone();

        egui::Panel::left("sidebar")
            .resizable(false)
            .default_size(240.0)
            .frame(
                egui::Frame::new()
                    .fill(p.panel)
                    .stroke(Stroke::new(1.0, p.border))
                    .inner_margin(egui::Margin::symmetric(14, 8)),
            )
            .show(ui, |ui| self.sidebar(ui, &p));

        egui::CentralPanel::default()
            .frame(
                egui::Frame::new()
                    .fill(p.bg)
                    .inner_margin(egui::Margin::symmetric(16, 20)),
            )
            .show(ui, |ui| self.main_area(ui, &p));

        self.editor_dialog(&ctx, &p);
    }
}

impl App {
    fn sidebar(&mut self, ui: &mut egui::Ui, p: &Pal) {
        let today = c::date_to_str(c::today());

        // Logo: abgehaktes Häkchen in Akzentfarbe + "ToDo"
        ui.horizontal(|ui| {
            let (rect, _) = ui.allocate_exact_size(Vec2::splat(18.0), egui::Sense::hover());
            let pp = ui.painter();
            pp.line_segment(
                [
                    Pos2::new(rect.min.x + 3.0, rect.min.y + 9.5),
                    Pos2::new(rect.min.x + 7.0, rect.min.y + 13.5),
                ],
                Stroke::new(2.6, p.accent),
            );
            pp.line_segment(
                [
                    Pos2::new(rect.min.x + 7.0, rect.min.y + 13.5),
                    Pos2::new(rect.min.x + 15.5, rect.min.y + 4.0),
                ],
                Stroke::new(2.6, p.accent),
            );
            ui.add(egui::Label::new(RichText::new("ToDo").size(17.0).strong().color(p.text)));
        });
        ui.add_space(12.0);

        // Akzent-Button "+ Aufgabe hinzufügen" (wie im Prototyp ganz oben)
        let btn = egui::Button::new(
            RichText::new("+ Aufgabe hinzufügen")
                .strong()
                .color(Color32::WHITE),
        )
        .fill(p.accent)
        .stroke(Stroke::NONE)
        .corner_radius(8u8)
        .min_size(Vec2::new(ui.available_width(), 32.0));
        if ui.add(btn).clicked() {
            let list = match &self.view {
                View::List(id) => Some(id.clone()),
                _ => None,
            };
            self.open_new_task(list);
        }
        ui.add_space(12.0);

        // Nav (Zähler = offene Aufgaben)
        if nav_btn(ui, p, "Inbox", self.view_is(&View::Inbox), Some(self.count_open(|t| t.list_id.is_none()))) {
            self.view = View::Inbox;
        }
        if nav_btn(ui, p, "Alle Aufgaben", self.view_is(&View::All), Some(self.count_open(|_| true))) {
            self.view = View::All;
        }
        if nav_btn(
            ui,
            p,
            "Heute fällig",
            self.view_is(&View::Today),
            Some(self.count_open(|t| t.due.as_deref() == Some(today.as_str()))),
        ) {
            self.view = View::Today;
        }
        if nav_btn(
            ui,
            p,
            "Geplant",
            self.view_is(&View::Planned),
            Some(self.count_open(|t| {
                t.due.as_deref().map(|d| d >= today.as_str()).unwrap_or(false)
            })),
        ) {
            self.view = View::Planned;
        }
        if nav_btn(
            ui,
            p,
            "Überfällig",
            self.view_is(&View::Overdue),
            Some(self.count_open(|t| {
                t.due.as_deref().map(|d| d < today.as_str()).unwrap_or(false)
            })),
        ) {
            self.view = View::Overdue;
        }

        ui.add_space(10.0);
        ui.add(
            egui::Label::new(
                RichText::new("MEINE PROJEKTE")
                    .size(11.0)
                    .strong()
                    .color(p.dim),
            ),
        );
        ui.add_space(4.0);

        let lists = self.lists.clone();
        for l in &lists {
            let active = self.view_is(&View::List(l.id.clone()));
            let name = format!("{}  {}", l.symbol, l.name);
            let id = l.id.clone();
            let color = h(&l.color, p.accent);
            let cnt = self.count_open(|t| t.list_id.as_deref() == Some(id.as_str()));
            let (rect, resp) =
                ui.allocate_exact_size(Vec2::new(ui.available_width(), 30.0), egui::Sense::click());
            if active || resp.hovered() {
                ui.painter()
                    .rect_filled(rect, 8u8, p.accent_soft);
            }
            let mut child = ui.new_child(egui::UiBuilder::new().max_rect(rect));
            child.horizontal(|ui| {
                ui.add_space(6.0);
                dot(ui, color);
                ui.add_space(6.0);
                let rt = if active {
                    RichText::new(name).strong().color(p.accent)
                } else {
                    RichText::new(name).color(p.text)
                };
                ui.add(egui::Label::new(rt).selectable(false));
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    ui.add_space(8.0);
                    ui.add(egui::Label::new(RichText::new(cnt.to_string()).size(12.0).color(p.dim)));
                });
            });
            if resp.clicked() {
                self.view = View::List(id);
            }
        }

        // Neues Projekt
        if self.adding_list {
            let resp = ui.add(
                egui::TextEdit::singleline(&mut self.new_list_name).hint_text("Name + Enter"),
            );
            if resp.has_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)) {
                let name = std::mem::take(&mut self.new_list_name);
                if !name.trim().is_empty() {
                    let _ = self.store.add_list(name.trim(), "#4f46e5", "∅");
                    self.reload();
                }
                self.adding_list = false;
            }
        } else if ui
            .add(egui::Button::new(
                RichText::new("+ Neues Projekt").color(p.dim),
            ))
            .clicked()
        {
            self.adding_list = true;
        }

        // Labels
        let labels = self.labels.clone();
        if !labels.is_empty() {
            ui.add_space(10.0);
            ui.add(
                egui::Label::new(
                    RichText::new("LABELS")
                        .size(11.0)
                        .strong()
                        .color(p.dim),
                ),
            );
            ui.add_space(4.0);
            for l in &labels {
                let active = self.label_filter.as_deref() == Some(l.id.as_str());
                let (name, id, color) = (l.name.clone(), l.id.clone(), l.color.clone());
                let (rect, resp) =
                    ui.allocate_exact_size(Vec2::new(ui.available_width(), 28.0), egui::Sense::click());
                if active || resp.hovered() {
                    ui.painter()
                        .rect_filled(rect, 8u8, p.accent_soft);
                }
                let mut child = ui.new_child(egui::UiBuilder::new().max_rect(rect));
                child.horizontal(|ui| {
                    ui.add_space(6.0);
                    dot(ui, h(&color, p.green));
                    ui.add_space(6.0);
                    ui.add(egui::Label::new(
                        RichText::new(name).color(if active { p.accent } else { p.text }),
                    ));
                });
                if resp.clicked() {
                    self.label_filter = if active { None } else { Some(id) };
                }
            }
        }

        // Fußzeile: Theme + DB-Pfad
        ui.with_layout(egui::Layout::bottom_up(egui::Align::LEFT), |ui| {
            ui.separator();
            ui.add_space(6.0);
            if ui
                .add(egui::Button::new(RichText::new("◐  Dark Mode".to_string()).color(p.dim)))
                .clicked()
            {
                self.dark = !self.dark;
            }
            ui.add(egui::Label::new(
                RichText::new(format!("DB: {}", self.db_path)).size(10.5).color(p.dim),
            ));
        });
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

    fn main_area(&mut self, ui: &mut egui::Ui, p: &Pal) {
        // Kopfzeile: Titel | Segmentierung | Suche | Theme
        ui.horizontal(|ui| {
            ui.add(egui::Label::new(
                RichText::new(self.view_title()).size(20.0).strong().color(p.text),
            ));
            ui.add_space(16.0);
            // Segment-Steuerung (wie .seg)
            let cur_mode = self.mode;
            let seg = |ui: &mut egui::Ui, m: Mode, label: &str| -> bool {
                let active = cur_mode == m;
                let text = if active {
                    RichText::new(label).strong().color(p.text)
                } else {
                    RichText::new(label).color(p.dim)
                };
                let btn = egui::Button::new(text)
                    .fill(if active { p.panel } else { Color32::TRANSPARENT })
                    .stroke(Stroke::new(1.0, if active { p.border } else { Color32::TRANSPARENT }))
                    .corner_radius(8u8)
                    .min_size(Vec2::new(64.0, 26.0));
                ui.add(btn).clicked()
            };
            egui::Frame::new()
                .fill(p.bg)
                .stroke(Stroke::new(1.0, p.border))
                .corner_radius(9.0)
                .inner_margin(egui::Margin::same(2))
                .show(ui, |ui| {
                    if seg(ui, Mode::Liste, "Liste") {
                        self.mode = Mode::Liste;
                    }
                    ui.separator();
                    if seg(ui, Mode::Board, "Board") {
                        self.mode = Mode::Board;
                    }
                    ui.separator();
                    if seg(ui, Mode::Kalender, "Kalender") {
                        self.mode = Mode::Kalender;
                    }
                });
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                ui.add(
                    egui::TextEdit::singleline(&mut self.search)
                        .hint_text("Suchen…")
                        .desired_width(220.0),
                );
                if ui
                    .add(egui::Button::new(RichText::new("◐").color(p.dim)))
                    .clicked()
                {
                    self.dark = !self.dark;
                }
            });
        });
        ui.add_space(10.0);

        // Toolbar: Status-Chips + Filter
        ui.horizontal(|ui| {
            if chip(ui, p, "Alle", self.status == StatusFilter::All) {
                self.status = StatusFilter::All;
            }
            if chip(ui, p, "Offen", self.status == StatusFilter::Open) {
                self.status = StatusFilter::Open;
            }
            if chip(ui, p, "Erledigt", self.status == StatusFilter::Done) {
                self.status = StatusFilter::Done;
            }
            ui.add_space(8.0);
            let prio_txt = match self.prio_filter {
                None => "Alle Prio".to_string(),
                Some(2) => "Dringend".to_string(),
                Some(1) => "Wichtig".to_string(),
                _ => "Normal".to_string(),
            };
            egui::ComboBox::from_id_salt("prio_filter")
                .selected_text(prio_txt)
                .show_ui(ui, |ui| {
                    ui.selectable_value(&mut self.prio_filter, None, "Alle Prio");
                    ui.selectable_value(&mut self.prio_filter, Some(0), "Normal");
                    ui.selectable_value(&mut self.prio_filter, Some(1), "Wichtig");
                    ui.selectable_value(&mut self.prio_filter, Some(2), "Dringend");
                });
            let labels = self.labels.clone();
            let label_txt = match &self.label_filter {
                None => "Alle Labels".to_string(),
                Some(id) => labels
                    .iter()
                    .find(|l| &l.id == id)
                    .map(|l| l.name.clone())
                    .unwrap_or_else(|| "Label".into()),
            };
            let mut lf = self.label_filter.clone();
            egui::ComboBox::from_id_salt("label_filter")
                .selected_text(label_txt)
                .show_ui(ui, |ui| {
                    if ui.selectable_value(&mut lf, None, "Alle Labels").clicked() {
                        self.label_filter = None;
                    }
                    for l in &labels {
                        if ui
                            .selectable_value(&mut lf, Some(l.id.clone()), l.name.clone())
                            .clicked()
                        {
                            self.label_filter = Some(l.id.clone());
                        }
                    }
                });
        });
        ui.add_space(8.0);

        match self.mode {
            Mode::Liste => self.list_view(ui, p),
            Mode::Board => self.board_view(ui, p),
            Mode::Kalender => {
                ui.add_space(30.0);
                ui.add(
                    egui::Label::new(
                        RichText::new("Kalender-Ansicht (Woche/Monat/Agenda) folgt als Nächster Schritt.")
                            .color(p.dim),
                    ),
                );
            }
        }
    }

    fn list_view(&mut self, ui: &mut egui::Ui, p: &Pal) {
        let tasks = self.filtered();
        let show_done_split = self.status == StatusFilter::All;
        let open: Vec<Task> = tasks.iter().filter(|t| !t.done).cloned().collect();
        let done: Vec<Task> = tasks.iter().filter(|t| t.done).cloned().collect();

        egui::ScrollArea::vertical()
            .auto_shrink([false, false])
            .show(ui, |ui| {
                for t in &open {
                    self.task_row(ui, p, t);
                    ui.add_space(2.0);
                }
                if show_done_split && !done.is_empty() {
                    ui.add_space(8.0);
                    ui.add(
                        egui::Label::new(
                            RichText::new(format!("Erledigt ({})", done.len()))
                                .size(11.5)
                                .strong()
                                .color(p.dim),
                        ),
                    );
                    ui.add_space(4.0);
                }
                for t in &done {
                    self.task_row(ui, p, t);
                    ui.add_space(2.0);
                }
                if tasks.is_empty() {
                    ui.add_space(24.0);
                    ui.add(
                        egui::Label::new(
                            RichText::new("Keine Aufgaben in dieser Ansicht").color(p.dim),
                        ),
                    );
                }
            });
    }

    /// Eine Aufgabenzeile wie im Prototyp (.task):
    /// [Checkbox] Titel(+↻, Unteraufgaben-Zähler) |Beschreibung| ⚑ |Datum| ●Projekt |Labels
    fn task_row(&mut self, ui: &mut egui::Ui, p: &Pal, t: &Task) {
        let (rect, row_resp) = ui.allocate_exact_size(
            Vec2::new(ui.available_width(), 42.0),
            egui::Sense::hover(),
        );
        // Hover-Hintergrund (accent_soft wie .task:hover)
        if row_resp.hovered() {
            ui.painter()
                .rect_filled(rect, 8u8, p.accent_soft);
        }

        let lists = self.lists.clone();
        let labels = self.labels.clone();
        let today = c::date_to_str(c::today());

        // Titel-Klick => Editor (eigene Sense, damit Checkbox/Datum nicht kollidieren)
        let meta_w = 220.0 + 18.0 + 96.0 + 128.0 + 148.0 + 24.0; // desc+prio+due+proj+labels+abstände
        let title_w = (rect.width() - meta_w - 46.0).max(120.0);
        let (trect, tresp) = ui.allocate_exact_size(Vec2::new(title_w, rect.height()), egui::Sense::click());
        let t_hover = tresp.hovered();

        let mut child = ui.new_child(egui::UiBuilder::new().max_rect(rect));
        child.style_mut().wrap_mode = Some(egui::TextWrapMode::Truncate);
        child.horizontal(|ui| {
            ui.add_space(8.0);
            let mut t = t.clone();
            let clicked = checkbox(ui, p, t.done);
            if clicked {
                let _ = self.store.toggle(&t.id);
                self.reload();
            }
            ui.add_space(6.0);

            // Titel-Spalte (eigener Klickbereich)
            let tchild_rect = trect;
            let mut tchild = ui.new_child(egui::UiBuilder::new().max_rect(tchild_rect));
            tchild.style_mut().wrap_mode = Some(egui::TextWrapMode::Truncate);
            tchild.vertical(|ui| {
                ui.add_space(6.0);
                ui.horizontal(|ui| {
                    if t.repeat.is_some() {
                        repeat_icon(ui, p);
                        ui.add_space(3.0);
                    }
                    let title = RichText::new(&t.title).size(13.5);
                    let title = if t.done {
                        title.strikethrough().color(p.dim)
                    } else if t.priority == 2 {
                        title.strong().color(p.danger)
                    } else {
                        title.color(p.text)
                    };
                    ui.add(egui::Label::new(title).selectable(false));
                });
                let subs = &t.subtasks;
                if !subs.is_empty() {
                    let done_n = subs.iter().filter(|s| s.done).count();
                    ui.add(egui::Label::new(
                        RichText::new(format!("{}/{} Unteraufgaben", done_n, subs.len()))
                            .size(11.0)
                            .color(p.dim),
                    ));
                }
            });

            // Spalten (feste Breiten wie im Prototyp)
            ui.add_space(8.0);
            // Beschreibung
            if !t.description.is_empty() {
                ui.add_sized(
                    Vec2::new(210.0, 18.0),
                    egui::Label::new(
                        RichText::new(&t.description).size(12.5).color(p.dim),
                    ),
                );
            } else {
                ui.add_sized(Vec2::new(210.0, 18.0), egui::Label::new(""));
            }
            ui.add_space(6.0);
            // Prio-Flagge
            prio_flag(ui, p, t.priority);
            ui.add_space(6.0);
            // Fällig (overdue rot fett, heute akzent fett)
            if let Some(d) = &t.due {
                let overdue = !t.done && &**d < today.as_str();
                let is_today = !t.done && d == today.as_str();
                let mut rt = RichText::new(c::human_due(&t)).size(12.5);
                if overdue {
                    rt = rt.strong().color(p.danger);
                } else if is_today {
                    rt = rt.strong().color(p.accent);
                } else {
                    rt = rt.color(p.dim);
                }
                ui.add_sized(Vec2::new(90.0, 18.0), egui::Label::new(rt).selectable(false));
            } else {
                ui.add_sized(Vec2::new(90.0, 18.0), egui::Label::new(""));
            }
            ui.add_space(6.0);
            // Projekt (Punkt + Name)
            let list_info = t
                .list_id
                .as_ref()
                .and_then(|id| lists.iter().find(|l| l.id == *id));
            if let Some(l) = list_info {
                dot(ui, h(&l.color, p.accent));
                ui.add_space(4.0);
                ui.add_sized(
                    Vec2::new(118.0, 18.0),
                    egui::Label::new(RichText::new(&l.name).size(12.5).color(p.dim)),
                );
            } else {
                ui.add_sized(Vec2::new(126.0, 18.0), egui::Label::new(""));
            }
            ui.add_space(6.0);
            // Labels (Punkte + Namen, max 2)
            let mut lx = ui.cursor().min.x;
            let mut shown = 0;
            for lid in &t.labels {
                if shown == 2 {
                    break;
                }
                if let Some(l) = labels.iter().find(|l| l.id == *lid) {
                    let pos = Pos2::new(lx + 4.0, ui.cursor().min.y + 9.0);
                    ui.painter()
                        .circle_filled(pos, 3.2, h(&l.color, p.green));
                    let name = if l.name.len() > 9 {
                        format!("{}…", &l.name[..9])
                    } else {
                        l.name.clone()
                    };
                    ui.painter().text(
                        Pos2::new(lx + 11.0, pos.y),
                        egui::Align2::LEFT_CENTER,
                        name,
                        egui::FontId::proportional(11.5),
                        p.dim,
                    );
                    lx += 11.0 + (l.name.chars().count().min(10) as f32) * 6.2 + 8.0;
                    shown += 1;
                }
            }
        });

        // Klick auf Titel => Editor
        if t_hover && tresp.clicked() {
            self.editing = Some(t.clone());
        }
    }

    fn board_view(&mut self, ui: &mut egui::Ui, p: &Pal) {
        let lists = self.lists.clone();
        let today = c::date_to_str(c::today());

        egui::ScrollArea::horizontal()
            .auto_shrink([false, false])
            .show(ui, |ui| {
                ui.horizontal_top(|ui| {
                    // Inbox-Spalte
                    self.board_column(ui, p, Some(("Inbox".to_string(), "#64748b".to_string())), None);
                    for l in &lists {
                        self.board_column(
                            ui,
                            p,
                            Some((l.name.clone(), l.color.clone())),
                            Some(l.id.clone()),
                        );
                    }
                });
            });
        let _ = today;
    }

    fn board_column(&mut self, ui: &mut egui::Ui, p: &Pal, head: Option<(String, String)>, list_id: Option<String>) {
        let tasks: Vec<Task> = self
            .all_tasks
            .iter()
            .filter(|t| match &list_id {
                None => t.list_id.is_none(),
                Some(id) => t.list_id.as_deref() == Some(id.as_str()),
            })
            .cloned()
            .collect();

        egui::Frame::new()
            .stroke(Stroke::new(1.0, p.border))
            .corner_radius(12.0)
            .inner_margin(egui::Margin::same(10))
            .show(ui, |ui| {
                ui.set_min_width(260.0);
                ui.set_max_width(280.0);
                // Kopf
                ui.horizontal(|ui| {
                    if let Some((name, color)) = &head {
                        dot(ui, h(color, p.accent));
                        ui.add_space(6.0);
                        ui.add(
                            egui::Label::new(
                                RichText::new(name).strong().color(p.text),
                            ),
                        );
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.add(
                            egui::Label::new(
                                RichText::new(format!("{}", tasks.iter().filter(|t| !t.done).count()))
                                    .size(12.0)
                                    .color(p.dim),
                            ),
                        );
                        if ui
                            .add(egui::Button::new(RichText::new("+").color(p.dim)))
                            .clicked()
                        {
                            self.open_new_task(list_id.clone());
                        }
                    });
                });
                ui.add_space(6.0);

                // Karten
                egui::ScrollArea::vertical()
                    .max_height(560.0)
                    .auto_shrink([false, true])
                    .show(ui, |ui| {
                        for t in tasks {
                            self.board_card(ui, p, &t);
                            ui.add_space(6.0);
                        }
                    });
            });
    }

    fn board_card(&mut self, ui: &mut egui::Ui, p: &Pal, t: &Task) {
        let today = c::date_to_str(c::today());
        let (rect, resp) = ui.allocate_exact_size(
            Vec2::new(ui.available_width().min(250.0), 58.0),
            egui::Sense::click(),
        );
        ui.painter().rect(
            rect,
            10u8,
            p.bg,
            Stroke::new(1.0, p.border),
            egui::StrokeKind::Middle,
        );
        let mut child = ui.new_child(egui::UiBuilder::new().max_rect(rect));
        child.style_mut().wrap_mode = Some(egui::TextWrapMode::Truncate);
        child.vertical(|ui| {
            ui.add_space(8.0);
            ui.horizontal(|ui| {
                if t.priority > 0 {
                    prio_flag(ui, p, t.priority);
                }
                let title = RichText::new(&t.title).size(13.0);
                let title = if t.done {
                    title.strikethrough().color(p.dim)
                } else {
                    title.color(p.text)
                };
                ui.add(egui::Label::new(title).selectable(false));
            });
            if let Some(d) = &t.due {
                let overdue = !t.done && &**d < today.as_str();
                let is_today = !t.done && d == today.as_str();
                let mut rt = RichText::new(c::human_due(&t)).size(11.5);
                rt = if overdue {
                    rt.strong().color(p.danger)
                } else if is_today {
                    rt.strong().color(p.accent)
                } else {
                    rt.color(p.dim)
                };
                ui.add(egui::Label::new(rt).selectable(false));
            }
        });
        if resp.clicked() {
            self.editing = Some(t.clone());
        }
    }

    // ---------- Editor-Dialog (Todoist-Layout wie im Prototyp) ----------

    fn editor_dialog(&mut self, ctx: &egui::Context, p: &Pal) {
        if self.editing.is_none() {
            return;
        }
        let lists = self.lists.clone();
        let labels = self.labels.clone();

        let mut cmd = EditorCmd::None;
        let mut sub_add = String::new();

        egui::Window::new("Aufgabe")
            .collapsible(false)
            .resizable(true)
            .default_size([560.0, 640.0])
            .default_pos([600.0, 120.0])
            .show(ctx, |ui| {
                // Titelzeile (groß, wie .td-title)
                let title_resp = ui.add(
                    egui::TextEdit::multiline(&mut self.editing.as_mut().unwrap().title)
                        .font(egui::TextStyle::Heading)
                        .hint_text("Titel")
                        .desired_rows(1)
                        .desired_width(f32::INFINITY),
                );
                ui.add_space(4.0);

                ui.add(
                    egui::Label::new(RichText::new("Beschreibung").size(11.5).strong().color(p.dim)),
                );
                ui.add(
                    egui::TextEdit::multiline(&mut self.editing.as_mut().unwrap().description)
                        .hint_text("Beschreibung…")
                        .desired_rows(4)
                        .desired_width(f32::INFINITY),
                );
                ui.add_space(8.0);

                let e = self.editing.as_mut().unwrap();

                // Fälligkeit + Quick-Buttons
                ui.horizontal(|ui| {
                    ui.add(egui::Label::new(RichText::new("Fällig").color(p.dim)));
                    let mut due = e.due.clone().unwrap_or_default();
                    if ui
                        .add(
                            egui::TextEdit::singleline(&mut due)
                                .hint_text("JJJJ-MM-TT")
                                .desired_width(110.0),
                        )
                        .changed()
                    {
                        e.due = if due.trim().is_empty() {
                            None
                        } else {
                            Some(due.trim().to_string())
                        };
                    }
                    for (label, days) in [("Heute", 0i64), ("Morgen", 1), ("+1 Woche", 7)] {
                        if ui
                            .add(egui::Button::new(RichText::new(label).size(12.0)))
                            .clicked()
                        {
                            e.due = Some(c::date_to_str(c::today() + chrono::Duration::days(days)));
                        }
                    }
                    if ui
                        .add(egui::Button::new(RichText::new("Kein Datum").size(12.0).color(p.danger)))
                        .clicked()
                    {
                        e.due = None;
                    }
                });
                ui.horizontal(|ui| {
                    ui.add(egui::Label::new(RichText::new("Uhrzeit").color(p.dim)));
                    let mut time = e.time.clone().unwrap_or_default();
                    if ui
                        .add(
                            egui::TextEdit::singleline(&mut time)
                                .hint_text("HH:MM")
                                .desired_width(80.0),
                        )
                        .changed()
                    {
                        e.time = if time.trim().is_empty() {
                            None
                        } else {
                            Some(time.trim().to_string())
                        };
                    }
                });
                ui.add_space(6.0);

                // Priorität + Liste
                ui.horizontal(|ui| {
                    let prio_txt = match e.priority {
                        2 => "Dringend".to_string(),
                        1 => "Wichtig".to_string(),
                        _ => "Normal".to_string(),
                    };
                    egui::ComboBox::from_id_salt("prio")
                        .selected_text(prio_txt)
                        .show_ui(ui, |ui| {
                            ui.selectable_value(&mut e.priority, 0, "Normal");
                            ui.selectable_value(&mut e.priority, 1, "Wichtig");
                            ui.selectable_value(&mut e.priority, 2, "Dringend");
                        });
                    ui.add_space(10.0);
                    let cur_list = e
                        .list_id
                        .as_ref()
                        .and_then(|id| lists.iter().find(|l| l.id == *id))
                        .map(|l| l.name.clone())
                        .unwrap_or_else(|| "Inbox".to_string());
                    egui::ComboBox::from_id_salt("list")
                        .selected_text(cur_list)
                        .show_ui(ui, |ui| {
                            if ui
                                .selectable_value(&mut e.list_id, None, "Inbox")
                                .clicked()
                            {}
                            for l in &lists {
                                ui.selectable_value(
                                    &mut e.list_id,
                                    Some(l.id.clone()),
                                    l.name.clone(),
                                );
                            }
                        });
                });
                ui.add_space(6.0);

                // Labels als Chips
                ui.horizontal_wrapped(|ui| {
                    ui.add(egui::Label::new(RichText::new("Labels").size(11.5).strong().color(p.dim)));
                    for l in &labels {
                        let active = e.labels.contains(&l.id);
                        let text = RichText::new(format!("● {}", l.name)).size(12.0);
                        let text = if active {
                            text.color(p.accent).strong()
                        } else {
                            text.color(p.dim)
                        };
                        let btn = egui::Button::new(text)
                            .fill(if active { p.accent_soft } else { Color32::TRANSPARENT })
                            .stroke(Stroke::new(1.0, if active { p.accent } else { p.border }))
                            .corner_radius(255u8)
                            .min_size(Vec2::new(0.0, 22.0));
                        if ui.add(btn).clicked() {
                            if active {
                                e.labels.retain(|x| x != &l.id);
                            } else {
                                e.labels.push(l.id.clone());
                            }
                        }
                    }
                });
                ui.add_space(6.0);

                // Wiederholung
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
                        None => e.repeat.is_none(),
                        Some(r) => e.repeat.as_ref() == Some(r),
                    })
                    .map(|(l, _)| l.to_string())
                    .unwrap_or_else(|| "Benutzerdefiniert".to_string());
                egui::ComboBox::from_id_salt("repeat")
                    .selected_text(cur_label)
                    .show_ui(ui, |ui| {
                        for (label, rep) in &opts {
                            ui.selectable_value(&mut e.repeat, rep.clone(), *label);
                        }
                    });

                ui.add_space(10.0);
                ui.separator();
                ui.add_space(6.0);

                // Unteraufgaben
                ui.add(
                    egui::Label::new(
                        RichText::new(format!("Unteraufgaben ({})", e.subtasks.len()))
                            .size(11.5)
                            .strong()
                            .color(p.dim),
                    ),
                );
                ui.add_space(4.0);
                let mut remove_sub: Option<usize> = None;
                let mut toggle_sub: Option<usize> = None;
                for (i, s) in e.subtasks.iter().enumerate() {
                    ui.horizontal(|ui| {
                        if checkbox(ui, p, s.done) {
                            toggle_sub = Some(i);
                        }
                        ui.add(
                            egui::Label::new(
                                RichText::new(&s.title).color(if s.done { p.dim } else { p.text }),
                            ),
                        );
                        if ui
                            .add(egui::Button::new(RichText::new("✕").size(11.0).color(p.dim)))
                            .clicked()
                        {
                            remove_sub = Some(i);
                        }
                    });
                }
                ui.horizontal(|ui| {
                    let resp = ui.add(
                        egui::TextEdit::singleline(&mut sub_add).hint_text("Unteraufgabe hinzufügen…"),
                    );
                    if (resp.has_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)))
                        || ui
                            .add(egui::Button::new(RichText::new("+").color(p.dim)))
                            .clicked()
                    {
                        if !sub_add.trim().is_empty() {
                            e.subtasks.push(todo_core::Subtask {
                                id: uuid::Uuid::new_v4().to_string(),
                                title: sub_add.trim().to_string(),
                                done: false,
                            });
                            sub_add.clear();
                        }
                    }
                });
                if let Some(i) = toggle_sub {
                    e.subtasks[i].done = !e.subtasks[i].done;
                }
                if let Some(i) = remove_sub {
                    e.subtasks.remove(i);
                }

                ui.add_space(12.0);
                ui.separator();
                ui.horizontal(|ui| {
                    let save = egui::Button::new(
                        RichText::new("Speichern").strong().color(Color32::WHITE),
                    )
                    .fill(p.accent)
                    .stroke(Stroke::NONE)
                    .corner_radius(8u8);
                    if ui.add(save).clicked() {
                        cmd = EditorCmd::Save;
                    }
                    if ui
                        .add(
                            egui::Button::new(
                                RichText::new("Löschen").color(p.danger),
                            ),
                        )
                        .clicked()
                    {
                        cmd = EditorCmd::Delete;
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui
                            .add(egui::Button::new(RichText::new("Schließen").color(p.dim)))
                            .clicked()
                        {
                            cmd = EditorCmd::Close;
                        }
                    });
                });
            });

        match cmd {
            EditorCmd::Save => {
                if let Some(t) = self.editing.take() {
                    self.save_new(&t);
                }
            }
            EditorCmd::Delete => {
                if let Some(t) = self.editing.take() {
                    if !t.id.is_empty() {
                        let _ = self.store.delete_task(&t.id);
                        self.reload();
                    }
                }
            }
            EditorCmd::Close => {
                self.editing = None;
            }
            EditorCmd::None => {}
        }
    }
}

enum EditorCmd {
    None,
    Save,
    Delete,
    Close,
}

fn main() -> eframe::Result {
    eframe::run_native(
        "Self-Hosted ToDo (Rust)",
        eframe::NativeOptions::default(),
        Box::new(|cc| Ok(Box::new(App::new(cc)))),
    )
}
