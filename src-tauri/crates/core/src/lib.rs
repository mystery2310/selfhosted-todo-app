//! todo-core – Domain-Modell + Persistenz (SQLite).
//! Wird vom Desktop-Client UND später vom Server (Axum) geteilt.

use rusqlite::{params, Connection, Result as SqlResult};
use serde::{Deserialize, Serialize};

// ---------- Datenmodell (spiegelt den localStorage-Prototyp v0.9.7) ----------

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct List {
    pub id: String,
    pub name: String,
    pub color: String,
    pub symbol: String,
    pub sort: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Label {
    pub id: String,
    pub name: String,
    pub color: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Hash)]
pub struct Subtask {
    pub id: String,
    pub title: String,
    pub done: bool,
}

/// repeat = { every: "daily"|"weekly"|"monthly", n, weekdays? } wie im Prototyp
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Hash)]
pub struct Repeat {
    pub every: String,
    pub n: i32,
    pub weekdays: Vec<u8>,
}

impl Repeat {
    pub fn daily(n: i32) -> Self { Self { every: "daily".into(), n, weekdays: vec![] } }
    pub fn weekly(n: i32) -> Self { Self { every: "weekly".into(), n, weekdays: vec![] } }
    pub fn monthly(n: i32) -> Self { Self { every: "monthly".into(), n, weekdays: vec![] } }

    pub fn label(&self) -> String {
        let n = self.n.max(1);
        let base = if n <= 1 {
            match self.every.as_str() {
                "weekly" => "Wöchentlich".to_string(),
                "monthly" => "Monatlich".to_string(),
                _ => "Täglich".to_string(),
            }
        } else {
            let plural = match self.every.as_str() {
                "weekly" => "Wochen",
                "monthly" => "Monaten",
                _ => "Tage",
            };
            format!("Alle {n} {plural}")
        };
        if self.every == "weekly" && !self.weekdays.is_empty() {
            let names = [
                "So.", "Mo.", "Di.", "Mi.", "Do.", "Fr.", "Sa.",
            ];
            let mut ws: Vec<String> = self
                .weekdays
                .iter()
                .map(|d| names[(*d as usize).min(6)].to_string())
                .collect();
            ws.sort();
            return format!("{base} – {}", ws.join(", "));
        }
        base
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Task {
    pub id: String,
    pub title: String,
    pub description: String,
    pub list_id: Option<String>,
    pub due: Option<String>,   // "YYYY-MM-DD"
    pub time: Option<String>,  // "HH:MM"
    pub priority: i32,         // 0 = Normal, 1 = Wichtig, 2 = Dringend
    pub done: bool,
    pub ord: f64,              // manuelle Reihenfolge
    pub created: String,
    pub labels: Vec<String>,
    pub subtasks: Vec<Subtask>,
    pub repeat: Option<Repeat>,
}

fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

/// Hash nur über die ID (genügt für DragDropItem in egui_dnd; f64 ist nicht Hash).
impl std::hash::Hash for Task {
    fn hash<H: std::hash::Hasher>(&self, state: &mut H) {
        self.id.hash(state);
    }
}

// ---------- Datums-Helfer (lokal, wie im Prototyp) ----------

use chrono::{Datelike, Local, NaiveDate};

const WEEKDAYS: [&str; 7] = [
    "Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag",
];
pub const MONTHS_SHORT: [&str; 12] = [
    "Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sep.", "Okt.", "Nov.", "Dez.",
];

pub fn today() -> NaiveDate {
    Local::now().date_naive()
}

pub fn date_to_str(d: NaiveDate) -> String {
    d.format("%Y-%m-%d").to_string()
}

pub fn parse_date(s: &str) -> Option<NaiveDate> {
    NaiveDate::parse_from_str(s, "%Y-%m-%d").ok()
}

pub fn add_days(days: i64) -> String {
    date_to_str(today() + chrono::Duration::days(days))
}

/// Lesbares Datum wie im Prototyp: „Heute“, „Morgen“, Wochentag, sonst „5. Dez.“
pub fn human_due(t: &Task) -> String {
    let base = match &t.due {
        Some(s) => match parse_date(s) {
            Some(d) => fmt_day(d),
            None => "?".to_string(),
        },
        None => String::new(),
    };
    match &t.time {
        Some(time) if !time.is_empty() => format!("{base} · {time}"),
        _ => base,
    }
}

fn fmt_day(d: NaiveDate) -> String {
    let t0 = today();
    let diff = (d - t0).num_days();
    if diff == 0 {
        return "Heute".to_string();
    }
    if diff == 1 {
        return "Morgen".to_string();
    }
    if diff == -1 {
        return "Gestern".to_string();
    }
    if diff > 1 && diff < 7 {
        return WEEKDAYS[d.weekday().num_days_from_sunday() as usize].to_string();
    }
    if d.year() == t0.year() {
        format!("{}. {}", d.day(), MONTHS_SHORT[(d.month() - 1) as usize])
    } else {
        format!("{}. {}.{}", d.day(), MONTHS_SHORT[(d.month() - 1) as usize], d.year())
    }
}

/// Nächste Fälligkeit nach einer erledigten Wiederholung (Port von nextDueDate)
pub fn next_due(due: Option<&str>, r: &Repeat) -> Option<String> {
    let base = due.and_then(parse_date).unwrap_or_else(today);
    let n = r.n.max(1) as i64;
    let d = match r.every.as_str() {
        "weekly" => {
            // Achtung: days(7*n), nicht weeks(7*n) – JS-Parität: addDays(base, 7*n)
            let mut d = base + chrono::Duration::days(7 * n);
            if !r.weekdays.is_empty() {
                for _ in 0..40 {
                    if r.weekdays
                        .contains(&(d.weekday().num_days_from_sunday() as u8))
                    {
                        break;
                    }
                    d += chrono::Duration::days(1);
                }
            }
            d
        }
        "monthly" => {
            let mut y = base.year();
            let mut m = base.month() + n as u32;
            while m > 12 {
                m -= 12;
                y += 1;
            }
            const MONTH_LEN: [u32; 12] = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
            let is_leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
            let max_day = if m == 2 && !is_leap { 28 } else { MONTH_LEN[(m - 1) as usize] };
            let day = base.day().min(max_day);
            NaiveDate::from_ymd_opt(y, m, day)?
        }
        _ => base + chrono::Duration::days(n), // daily
    };
    Some(date_to_str(d))
}

// ---------- SQLite-Store ----------

pub struct Store {
    conn: Connection,
}

impl Store {
    pub fn open(path: &str) -> SqlResult<Self> {
        let conn = Connection::open(path)?;
        let store = Self { conn };
        store.migrate()?;
        store.advance_recurring()?;
        Ok(store)
    }

    fn migrate(&self) -> SqlResult<()> {
        self.conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS lists (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                color TEXT NOT NULL DEFAULT '#7c3aed',
                symbol TEXT NOT NULL DEFAULT '∅',
                sort INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS labels (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                color TEXT NOT NULL DEFAULT '#16a34a'
            );
            CREATE TABLE IF NOT EXISTS tasks (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                list_id TEXT,
                due TEXT,
                time TEXT,
                priority INTEGER NOT NULL DEFAULT 1,
                done INTEGER NOT NULL DEFAULT 0,
                ord REAL NOT NULL DEFAULT 0,
                created TEXT NOT NULL DEFAULT '',
                labels TEXT NOT NULL DEFAULT '[]',
                subtasks TEXT NOT NULL DEFAULT '[]',
                repeat TEXT
            );
            CREATE TABLE IF NOT EXISTS app_state (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            "#,
        )
    }

    /// Kompletten Blob (JSON) unter `key` speichern – z. B. der UI-State der Tauri-App.
    pub fn set_blob(&self, key: &str, value: &str) -> SqlResult<()> {
        self.conn.execute(
            "INSERT INTO app_state (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    /// Blob zu `key` holen, falls vorhanden.
    pub fn get_blob(&self, key: &str) -> SqlResult<Option<String>> {
        let value = self
            .conn
            .query_row(
                "SELECT value FROM app_state WHERE key = ?1",
                params![key],
                |r| r.get::<_, String>(0),
            )
            .ok();
        Ok(value)
    }

    pub fn is_empty(&self) -> SqlResult<bool> {
        let n: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM tasks", [], |r| r.get(0))?;
        Ok(n == 0)
    }

    // ----- Listen -----

    pub fn lists(&self) -> SqlResult<Vec<List>> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, name, color, symbol, sort FROM lists ORDER BY sort, name")?;
        let rows = stmt.query_map([], |row| {
            Ok(List {
                id: row.get("id")?,
                name: row.get("name")?,
                color: row.get("color")?,
                symbol: row.get("symbol")?,
                sort: row.get("sort")?,
            })
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>().map_err(Into::into)
    }

    pub fn add_list(&self, name: &str, color: &str, symbol: &str) -> SqlResult<List> {
        let id = new_id();
        let sort: i64 = self
            .conn
            .query_row("SELECT COALESCE(MAX(sort), -1) + 1 FROM lists", [], |r| r.get(0))?;
        self.conn.execute(
            "INSERT INTO lists (id, name, color, symbol, sort) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, name, color, symbol, sort],
        )?;
        Ok(List {
            id,
            name: name.to_string(),
            color: color.to_string(),
            symbol: symbol.to_string(),
            sort,
        })
    }

    pub fn rename_list(&self, id: &str, name: &str) -> SqlResult<()> {
        self.conn
            .execute("UPDATE lists SET name = ?1 WHERE id = ?2", params![name, id])?;
        Ok(())
    }

    pub fn delete_list(&self, id: &str) -> SqlResult<()> {
        self.conn
            .execute("UPDATE tasks SET list_id = NULL WHERE list_id = ?1", params![id])?;
        self.conn.execute("DELETE FROM lists WHERE id = ?1", params![id])?;
        Ok(())
    }

    // ----- Labels -----

    pub fn labels(&self) -> SqlResult<Vec<Label>> {
        let mut stmt =
            self.conn.prepare("SELECT id, name, color FROM labels ORDER BY name")?;
        let rows = stmt.query_map([], |row| {
            Ok(Label {
                id: row.get("id")?,
                name: row.get("name")?,
                color: row.get("color")?,
            })
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>().map_err(Into::into)
    }

    pub fn add_label(&self, name: &str, color: &str) -> SqlResult<()> {
        self.conn.execute(
            "INSERT OR REPLACE INTO labels (id, name, color) VALUES (?1, ?2, ?3)",
            params![new_id(), name, color],
        )?;
        Ok(())
    }

    // ----- Aufgaben -----

    fn task_from_row(row: &rusqlite::Row) -> rusqlite::Result<Task> {
        Ok(Task {
            id: row.get("id")?,
            title: row.get("title")?,
            description: row.get("description")?,
            list_id: row.get("list_id")?,
            due: row.get("due")?,
            time: row.get("time")?,
            priority: row.get("priority")?,
            done: row.get::<_, i64>("done")? != 0,
            ord: row.get("ord")?,
            created: row.get("created")?,
            labels: serde_json::from_str(&row.get::<_, String>("labels")?)
                .unwrap_or_default(),
            subtasks: serde_json::from_str(&row.get::<_, String>("subtasks")?)
                .unwrap_or_default(),
            repeat: row
                .get::<_, Option<String>>("repeat")?
                .and_then(|s| serde_json::from_str(&s).ok()),
        })
    }

    pub fn all_tasks(&self) -> SqlResult<Vec<Task>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, title, description, list_id, due, time, priority, done, ord, created, labels, subtasks, repeat FROM tasks",
        )?;
        let rows = stmt.query_map([], Self::task_from_row)?;
        rows.collect::<rusqlite::Result<Vec<_>>>().map_err(Into::into)
    }

    pub fn get_task(&self, id: &str) -> SqlResult<Option<Task>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, title, description, list_id, due, time, priority, done, ord, created, labels, subtasks, repeat FROM tasks WHERE id = ?1",
        )?;
        let mut rows = stmt.query(params![id])?;
        match rows.next()? {
            Some(row) => Ok(Some(Self::task_from_row(row)?)),
            None => Ok(None),
        }
    }

    pub fn save_task(&self, t: &Task) -> SqlResult<()> {
        self.conn.execute(
            r#"INSERT INTO tasks (id, title, description, list_id, due, time, priority, done, ord, created, labels, subtasks, repeat)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
               ON CONFLICT(id) DO UPDATE SET
                 title = ?2, description = ?3, list_id = ?4, due = ?5, time = ?6,
                 priority = ?7, done = ?8, ord = ?9, labels = ?11, subtasks = ?12, repeat = ?13"#,
            params![
                t.id,
                t.title,
                t.description,
                t.list_id,
                t.due,
                t.time,
                t.priority,
                t.done as i64,
                t.ord,
                t.created,
                serde_json::to_string(&t.labels).unwrap_or_else(|_| "[]".into()),
                serde_json::to_string(&t.subtasks).unwrap_or_else(|_| "[]".into()),
                t.repeat.as_ref()
                    .map(|r| serde_json::to_string(r).ok())
                    .flatten(),
            ],
        )?;
        Ok(())
    }

    pub fn delete_task(&self, id: &str) -> SqlResult<()> {
        self.conn
            .execute("DELETE FROM tasks WHERE id = ?1", params![id])?;
        Ok(())
    }

    fn max_ord(&self) -> SqlResult<f64> {
        self.conn
            .query_row("SELECT COALESCE(MAX(ord), 0) FROM tasks", [], |r| r.get(0))
    }

    /// Neue Aufgabe anlegen (hängt ans Ende der Sortierung)
    pub fn add_task(&self, title: &str, list_id: Option<&str>) -> SqlResult<Task> {
        let t = Task {
            id: new_id(),
            title: title.to_string(),
            description: String::new(),
            list_id: list_id.map(|s| s.to_string()),
            due: None,
            time: None,
            priority: 1,
            done: false,
            ord: self.max_ord()? + 1.0,
            created: date_to_str(today()),
            labels: vec![],
            subtasks: vec![],
            repeat: None,
        };
        self.save_task(&t)?;
        Ok(t)
    }

    /// Abhaken wie im Prototyp: normales Task => done; Wiederholung =>
    /// alte Aufgabe wird done, nächste Instanz entsteht mit neuem Datum.
    pub fn toggle(&self, id: &str) -> SqlResult<()> {
        let Some(mut t) = self.get_task(id)? else {
            return Ok(());
        };
        let new_done = !t.done;
        t.done = new_done;
        if new_done {
            if let Some(r) = t.repeat.clone() {
                if let Some(nd) = next_due(t.due.as_deref(), &r) {
                    let mut next = t.clone();
                    next.id = new_id();
                    next.due = Some(nd);
                    next.done = false;
                    next.subtasks = vec![]; // Semantik wie Prototyp: ohne Subtasks
                    next.ord = self.max_ord()? + 1.0;
                    next.created = date_to_str(today());
                    self.save_task(&next)?;
                }
            }
        }
        self.save_task(&t)
    }

    /// Überfällige Wiederholer beim Start nachziehen (Port von advanceRecurringTasks):
    /// auf das nächste Datum klettern, bis heute/zukunft erreicht ist (Guard: 366).
    pub fn advance_recurring(&self) -> SqlResult<()> {
        let today = date_to_str(today());
        for t in self.all_tasks()? {
            let Some(rep) = &t.repeat else { continue };
            let Some(due) = &t.due else { continue };
            if t.done || due >= &today {
                continue;
            }
            let mut cur = due.clone();
            let mut guard = 0;
            while cur < today && guard < 366 {
                match next_due(Some(&cur), rep) {
                    Some(nd) => cur = nd, // Nächstes Datum immer übernehmen (auch heute/zukunft)
                    None => break,
                }
                guard += 1;
            }
            if cur == *due || cur < today {
                continue; // nichts bewegt (Sollte nicht passieren) – alten Stand behalten
            }
            let mut t = t;
            t.due = Some(cur);
            self.save_task(&t)?;
        }
        Ok(())
    }

    // ----- Seed (spiegelt seedState() des Prototyps) -----

    pub fn seed(&self) -> SqlResult<()> {
        self.add_list("Privat", "#7c3aed", "🏠")?;
        self.add_list("Arbeit", "#2563eb", "💼")?;
        self.add_label("Zuhause", "#16a34a")?;
        self.add_label("Wichtig", "#dc2626")?;
        let lists = self.lists()?;
        let labels = self.labels()?;
        let privat = lists.iter().find(|l| l.name == "Privat").map(|l| l.id.clone());
        let arbeit = lists.iter().find(|l| l.name == "Arbeit").map(|l| l.id.clone());
        // Nach Name suchen, nicht nach Reihenfolge (ORDER BY name liefert "Wichtig" zuerst)
        let find_label = |n: &str| labels.iter().find(|l| l.name == n).map(|l| l.id.clone());
        let zuhause = find_label("Zuhause");
        let wichtig = find_label("Wichtig");
        let mk = |title: &str, desc: &str, list: Option<String>, due: Option<String>, prio: i32, done: bool, labels: Vec<String>| Task {
            id: new_id(),
            title: title.into(),
            description: desc.into(),
            list_id: list,
            due,
            time: None,
            priority: prio,
            done,
            ord: 0.0,
            created: date_to_str(today()),
            labels,
            subtasks: vec![],
            repeat: None,
        };
        let tasks = vec![
            mk("Rust-Core ausprobieren 🎉", "Diese App läuft jetzt nativ in Rust: egui-GUI + SQLite unter ~/.local/share/todo-rust/", None, Some(date_to_str(today())), 2, false, vec![zuhause.clone().unwrap_or_default()]),
            mk("Einkaufsliste machen", "", privat.clone(), Some(add_days(1)), 1, false, vec![zuhause.clone().unwrap_or_default()]),
            mk("Wochenreport schreiben", "Kurze Zusammenfassung der Fortschritte.", arbeit.clone(), Some(date_to_str(today())), 2, false, vec![wichtig.clone().unwrap_or_default()]),
            mk("Steuerunterlagen sortieren", "", privat, Some(add_days(-1)), 1, false, vec![]),
            mk("Git-Repo für die App anlegen", "", arbeit, None, 0, true, vec![]),
        ];
        for (i, t) in tasks.into_iter().enumerate() {
            let mut t = t;
            t.ord = i as f64;
            self.save_task(&t)?;
        }
        Ok(())
    }
}

// ---------- Tests ----------

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp_store() -> Store {
        let path = std::env::temp_dir().join(format!("todo-test-{}.sqlite", uuid::Uuid::new_v4()));
        let _ = std::fs::remove_file(&path);
        Store::open(path.to_str().unwrap()).unwrap()
    }

    #[test]
    fn seed_and_toggle() {
        let s = tmp_store();
        assert!(s.is_empty().unwrap());
        s.seed().unwrap();
        assert_eq!(s.lists().unwrap().len(), 2);
        assert_eq!(s.all_tasks().unwrap().len(), 5);
        let t = s.all_tasks().unwrap().remove(0);
        s.toggle(&t.id).unwrap();
        assert!(s.get_task(&t.id).unwrap().unwrap().done);
        s.toggle(&t.id).unwrap();
        assert!(!s.get_task(&t.id).unwrap().unwrap().done);
    }

    #[test]
    fn recurring_creates_next_instance() {
        let s = tmp_store();
        s.add_list("Test", "#000", "∅").unwrap();
        let rep = Repeat { every: "daily".into(), n: 1, weekdays: vec![] };
        let t = Task {
            id: new_id(),
            title: "Wiederholung".into(),
            description: String::new(),
            list_id: None,
            due: Some(add_days(0)),
            time: None,
            priority: 1,
            done: false,
            ord: 1.0,
            created: date_to_str(today()),
            labels: vec![],
            subtasks: vec![Subtask { id: new_id(), title: "altsystem".into(), done: false }],
            repeat: Some(rep),
        };
        s.save_task(&t).unwrap();
        s.toggle(&t.id).unwrap();
        let tasks = s.all_tasks().unwrap();
        assert_eq!(tasks.len(), 2);
        let next = tasks.iter().find(|x| !x.done).unwrap();
        assert_eq!(next.due.as_deref(), Some(add_days(1).as_str()));
        assert!(next.subtasks.is_empty(), "nächste Instanz darf keine Subtasks erben");
    }

    #[test]
    fn next_due_monthly_clamps() {
        // 31.01. + 1 Monat => 28./29.02.
        let r = Repeat { every: "monthly".into(), n: 1, weekdays: vec![] };
        let nd = next_due(Some("2026-01-31"), &r).unwrap();
        assert_eq!(nd, "2026-02-28");
    }

    #[test]
    fn next_due_weekly_n1_and_n2() {
        // Wöchentlich: +7 Tage (n=1) bzw. +14 Tage (n=2) – JS-Parität (addDays(base, 7*n))
        let r1 = Repeat { every: "weekly".into(), n: 1, weekdays: vec![] };
        assert_eq!(next_due(Some("2026-12-07"), &r1).unwrap(), "2026-12-14");
        let r2 = Repeat { every: "weekly".into(), n: 2, weekdays: vec![] };
        assert_eq!(next_due(Some("2026-12-07"), &r2).unwrap(), "2026-12-21");
    }

    #[test]
    fn advance_recurring_moves_overdue_to_today() {
        // Täglich, gestern fällig => nach advance: heute (nicht auf altem Datum kleben bleiben)
        let s = tmp_store();
        let rep = Repeat { every: "daily".into(), n: 1, weekdays: vec![] };
        let yesterday = add_days(-1);
        let t = Task {
            id: new_id(),
            title: "Überfällig".into(),
            description: String::new(),
            list_id: None,
            due: Some(yesterday.clone()),
            time: None,
            priority: 1,
            done: false,
            ord: 1.0,
            created: date_to_str(today()),
            labels: vec![],
            subtasks: vec![],
            repeat: Some(rep),
        };
        s.save_task(&t).unwrap();
        s.advance_recurring().unwrap();
        let t2 = s.get_task(&t.id).unwrap().unwrap();
        assert_eq!(t2.due.as_deref(), Some(date_to_str(today()).as_str()));
    }

    #[test]
    fn advance_recurring_weekly_climbs_multiple_steps() {
        // Wöchentlich, 15 Tage überfällig => -15 +7 +7 +7 = +6 (erstes Datum ab heute)
        let s = tmp_store();
        let rep = Repeat { every: "weekly".into(), n: 1, weekdays: vec![] };
        let t = Task {
            id: new_id(),
            title: "Wochen-Abo".into(),
            description: String::new(),
            list_id: None,
            due: Some(add_days(-15)),
            time: None,
            priority: 1,
            done: false,
            ord: 1.0,
            created: date_to_str(today()),
            labels: vec![],
            subtasks: vec![],
            repeat: Some(rep),
        };
        s.save_task(&t).unwrap();
        s.advance_recurring().unwrap();
        let t2 = s.get_task(&t.id).unwrap().unwrap();
        assert_eq!(t2.due.as_deref(), Some(add_days(6).as_str()));
    }
}
