//! The menu and the dispatch to each command.

use crate::cli::{Failure, ParsedArgs, object, text};
use crate::jsval::JsValue;
use crate::store::{Database, Workspace};
use rusqlite::Params;

mod config;
mod digest;
mod feed;
mod offer;
mod profile;
mod provider;
mod queue;

const MARKET_STATUSES: &str = "screened shortlisted rejected held let sold gone";
const USER_STATUSES: &str = "none viewed favorited viewing_requested visited rejected_by_user";

const MENU: &str = "version|validate|offer get <id>|scan [--provider id]|init --file <file>|\
    config get|config set <file>|config import [--name <name>]|queue|feed status|feed fill|\
    feed empty|verdict set|interact|profile|filter list|filter check <id>|provider list|\
    provider test <id>|publish now";
/// The menu entries that run here: add each one when it is ported.
const PORTED: [&str; 6] = [
    "version",
    "offer get <id>",
    "config get",
    "queue",
    "feed status",
    "provider list",
];

pub(crate) fn help() -> JsValue {
    let commands = MENU.split('|').map(|name| {
        let status = match name {
            _ if PORTED.contains(&name) => "implemented",
            // `profile get` and `profile digest` run here, `profile set` does not.
            "profile" => "read-only",
            _ => "not-ported",
        };
        JsValue::Obj(object([("name", text(name)), ("status", text(status))]))
    });
    JsValue::Obj(object([("commands", JsValue::Arr(commands.collect()))]))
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
        "offer" => offer::run(args, workspace),
        "config" => config::run(args, workspace),
        "provider" => provider::run(args, workspace),
        "profile" => profile::run(args, workspace),
        "validate" | "init" | "filter" | "verdict" | "interact" | "publish" | "scan" => {
            Err(not_ported(command))
        }
        _ => {
            let message = format!("unknown command: {command}");
            Err(Failure::new("UNKNOWN_COMMAND", message)
                .hint("run housing-ops help for the command list"))
        }
    }
}
