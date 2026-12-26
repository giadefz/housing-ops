//! `config get`. Setting and importing write, so they stay with the TypeScript engine.

use super::not_ported;
use crate::cli::{Failure, ParsedArgs};
use crate::jsval::JsValue;
use crate::schema;
use crate::store::Workspace;

const SYNTAX: &str = "config get | config set <file> | config import [--name <name>] [--force]";

pub(super) fn run(args: &ParsedArgs, workspace: &Workspace) -> Result<JsValue, Failure> {
    match args.rest.first().map(String::as_str) {
        Some("get") => {}
        Some(word @ ("set" | "import")) => return Err(not_ported(&format!("config {word}"))),
        _ => return Err(Failure::usage(SYNTAX)),
    }
    schema::config(workspace.database()?)?.unwrap_or_else(|| {
        let message = "config not initialized — run housing-ops init";
        Err(Failure::new("CONFIG_NOT_FOUND", message)
            .hint("run housing-ops init")
            .logged("ConfigNotFoundError"))
    })
}
