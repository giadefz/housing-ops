//! The menu and the dispatch to each command.

use crate::cli::{Failure, ParsedArgs, object, text};
use crate::jsval::JsValue;
use crate::store::{Database, Workspace};
use rusqlite::Params;

mod feed;
mod queue;

const MARKET_STATUSES: [&str; 7] = [
    "screened",
    "shortlisted",
    "rejected",
    "held",
    "let",
    "sold",
    "gone",
];
const USER_STATUSES: [&str; 6] = [
    "none",
    "viewed",
    "favorited",
    "viewing_requested",
    "visited",
    "rejected_by_user",
];

const MENU: [&str; 20] = [
    "version",
    "validate",
    "offer get <id>",
    "scan [--provider id]",
    "init --file <file>",
    "config get",
    "config set <file>",
    "config import [--name <name>]",
    "queue",
    "feed status",
    "feed fill",
    "feed empty",
    "verdict set",
    "interact",
    "profile",
    "filter list",
    "filter check <id>",
    "provider list",
    "provider test <id>",
    "publish now",
];
/// The menu entries that run here: add each one when it is ported.
const PORTED: [&str; 4] = ["version", "offer get <id>", "queue", "feed status"];

pub(crate) fn help() -> JsValue {
    let commands = MENU.map(|name| {
        let status = if PORTED.contains(&name) {
            "implemented"
        } else {
            "not-ported"
        };
        JsValue::Obj(object([("name", text(name)), ("status", text(status))]))
    });
    JsValue::Obj(object([("commands", JsValue::Arr(commands.into()))]))
}

/// A `SELECT COUNT(*) AS count` query.
fn count(database: &Database, sql: &str, params: impl Params) -> Result<f64, Failure> {
    let rows = database.select(sql, params)?;
    Ok(match rows.first().and_then(|row| row.get("count")) {
        Some(JsValue::Num(count)) => *count,
        _ => 0.0,
    })
}

fn not_ported(command: &str) -> Failure {
    let message = format!("{command} is not ported to Rust: use the TypeScript engine");
    Failure::new("NOT_PORTED", message).logged("NotPortedError")
}

pub(crate) fn dispatch(
    command: &str,
    args: &ParsedArgs,
    workspace: &Workspace,
) -> Result<JsValue, Failure> {
    match command {
        "version" => Ok(JsValue::Obj(object([
            ("core", text("0.1.0")),
            ("api", JsValue::Num(2.0)),
        ]))),
        "queue" => queue::list(args, workspace),
        "feed" => feed::run(args, workspace),
        "offer" => {
            workspace.database()?;
            Err(not_ported(command))
        }
        // With no database the TypeScript engine lists nothing.
        "provider"
            if !workspace.is_initialized()
                && args.rest.first().is_some_and(|word| word == "list") =>
        {
            Ok(JsValue::Arr(Vec::new()))
        }
        "validate" | "init" | "config" | "filter" | "provider" | "verdict" | "interact"
        | "profile" | "publish" | "scan" => Err(not_ported(command)),
        _ => {
            let message = format!("unknown command: {command}");
            Err(Failure::new("UNKNOWN_COMMAND", message)
                .hint("run housing-ops help for the command list"))
        }
    }
}
