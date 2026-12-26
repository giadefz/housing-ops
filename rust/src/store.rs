//! The workspace database, opened read-only: one connection and one transaction per command.

use std::path::Path;
use std::time::Duration;

use rusqlite::{Connection, OpenFlags, Params, types::ValueRef};

use crate::cli::{Failure, text};
use crate::jsval::{JsObject, JsString, JsValue};

/// The schema the TypeScript engine migrates to. Nothing is migrated here.
const SCHEMA: f64 = 2.0;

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

    pub(crate) fn is_initialized(&self) -> bool {
        self.database.is_some()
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
        let names: Vec<JsString> = statement
            .column_names()
            .into_iter()
            .map(JsString::from_str)
            .collect();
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
