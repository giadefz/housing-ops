//! The workspace database, opened read-only: one connection and one transaction per command.

use std::fmt::Display;
use std::path::Path;
use std::time::Duration;

use rusqlite::{Connection, OpenFlags, Params, types::ValueRef};

use crate::cli::{Failure, text};
use crate::jsval::{self, JsObject, JsString, JsValue};

/// The schema the TypeScript engine migrates to. Nothing is migrated here.
const SCHEMA: f64 = 2.0;
/// The only member the command line acts as.
pub(crate) const MEMBER: &str = "local";

pub(crate) struct Workspace<'a> {
    root: &'a Path,
    database: Option<Database>,
}

pub(crate) struct Database(Connection);

impl<'a> Workspace<'a> {
    /// Opens the database, when there is one, and refuses any other schema.
    pub(crate) fn open(root: &'a Path) -> Result<Self, Failure> {
        let file = root.join("data").join("housing.db");
        let database = file.exists().then(|| Database::open(&file)).transpose()?;
        Ok(Self { root, database })
    }

    pub(crate) fn database(&self) -> Result<&Database, Failure> {
        self.database.as_ref().ok_or_else(|| {
            let root = self.root.display();
            let message = format!("no datastore under {root} — run housing-ops init");
            Failure::new("WORKSPACE_NOT_INITIALIZED", message)
                .hint("run housing-ops init")
                .logged("StoreNotInitializedError")
        })
    }
}

fn broken(error: rusqlite::Error) -> Failure {
    Failure::internal(error).logged("SqliteError")
}

impl Database {
    fn open(file: &Path) -> Result<Self, Failure> {
        // Without the create flag a missing file stays missing.
        let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
        let connection = Connection::open_with_flags(file, flags).map_err(broken)?;
        connection
            .busy_timeout(Duration::from_millis(5000))
            .map_err(broken)?;
        // Never committed: every row of one command comes from the same instant.
        connection.execute_batch("BEGIN").map_err(broken)?;
        let database = Self(connection);
        let version = database.schema_version()?;
        if version != SCHEMA {
            let message = format!(
                "database schema version {version} is not supported, only {SCHEMA}: \
                 use the TypeScript engine"
            );
            return Err(Failure::new("SCHEMA_UNSUPPORTED", message).logged("SchemaError"));
        }
        Ok(database)
    }

    fn schema_version(&self) -> Result<f64, Failure> {
        let table = "SELECT name FROM sqlite_master WHERE type = 'table' AND name = '_migrations'";
        if self.select(table, [])?.is_empty() {
            return Ok(0.0);
        }
        let rows = self.select("SELECT MAX(version) AS version FROM _migrations", [])?;
        Ok(match rows.first().and_then(|row| row.get("version")) {
            Some(JsValue::Num(version)) => *version,
            _ => 0.0,
        })
    }

    /// Every row, as an object from column name to value.
    pub(crate) fn select(&self, sql: &str, params: impl Params) -> Result<Vec<JsObject>, Failure> {
        let mut statement = self.0.prepare(sql).map_err(broken)?;
        let names: Vec<JsString> = statement.column_names().map(JsString::from_str).collect();
        let mut rows = statement.query(params).map_err(broken)?;
        let mut all = Vec::new();
        while let Some(row) = rows.next().map_err(broken)? {
            let mut object = JsObject::new();
            for (at, name) in names.iter().enumerate() {
                let value = match row.get_ref(at).map_err(broken)? {
                    ValueRef::Null => JsValue::Null,
                    ValueRef::Integer(n) => JsValue::Num(n as f64),
                    ValueRef::Real(n) => JsValue::Num(n),
                    ValueRef::Text(bytes) => text(&String::from_utf8_lossy(bytes)),
                    // Neither text nor number, so every check on the column refuses it.
                    ValueRef::Blob(_) => JsValue::Arr(Vec::new()),
                };
                object.set(name.clone(), value);
            }
            all.push(object);
        }
        Ok(all)
    }
}

/// What a column must hold to be read.
pub(crate) enum Kind {
    Text,
    /// Text that is checked and left out of the result.
    Unlisted,
    Number,
    /// Text holding a JSON document.
    Json,
    /// One of the words, separated by spaces.
    OneOf(&'static str),
    /// NULL is allowed, and the result then omits the member.
    Nullable(&'static Kind),
}

pub(crate) fn corrupt(table: &str, column: &str, reason: impl Display) -> Failure {
    let message = format!("corrupt {table} record: {column}: {reason}");
    Failure::internal(message).logged("CorruptRecordError")
}

/// One column of a row, `None` for an allowed NULL.
pub(crate) fn field(
    row: &JsObject,
    table: &str,
    column: &str,
    kind: &Kind,
) -> Result<Option<JsValue>, Failure> {
    let refused = || corrupt(table, column, "unexpected value");
    let value = row.get(column).ok_or_else(refused)?;
    let fits = match (kind, value) {
        (Kind::Nullable(_), JsValue::Null) => return Ok(None),
        (Kind::Nullable(inner), _) => return field(row, table, column, inner),
        (Kind::Json, JsValue::Str(s)) => {
            let document = jsval::parse(&s.to_lossy());
            return document
                .map(Some)
                .map_err(|error| corrupt(table, column, error));
        }
        (Kind::Unlisted, JsValue::Str(_)) => return Ok(None),
        (Kind::Text, JsValue::Str(_)) => true,
        (Kind::OneOf(words), JsValue::Str(s)) => words.split(' ').any(|w| s.as_str() == Some(w)),
        (Kind::Number, JsValue::Num(n)) => n.is_finite(),
        _ => false,
    };
    fits.then(|| Some(value.clone())).ok_or_else(refused)
}

/// Checks every column of a row, text unless `kinds` says otherwise, and keeps the order.
pub(crate) fn record(
    table: &str,
    row: &JsObject,
    kinds: &[(&str, Kind)],
) -> Result<JsObject, Failure> {
    let mut out = JsObject::new();
    for (name, _) in row.iter() {
        let column = name.to_lossy();
        let kind = kinds.iter().find(|(member, _)| *member == column);
        let kind = kind.map_or(&Kind::Text, |(_, kind)| kind);
        if let Some(value) = field(row, table, &column, kind)? {
            out.set(name.clone(), value);
        }
    }
    Ok(out)
}
