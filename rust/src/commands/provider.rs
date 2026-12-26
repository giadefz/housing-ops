//! `provider list`. A provider test runs a program, so it stays with the TypeScript engine.

use super::not_ported;
use crate::cli::{Failure, ParsedArgs};
use crate::jsval::{JsObject, JsString, JsValue};
use crate::schema;
use crate::store::Workspace;

const SUMMARY: [&str; 5] = ["id", "type", "country", "markets", "enabled"];

pub(super) fn run(args: &ParsedArgs, workspace: &Workspace) -> Result<JsValue, Failure> {
    match args.rest.as_slice() {
        [subcommand, ..] if subcommand == "list" => {}
        [subcommand, _, ..] if subcommand == "test" => return Err(not_ported("provider test")),
        _ => return Err(Failure::usage("provider list | provider test <id>")),
    }
    // With no database, or a corrupt config, the TypeScript engine lists nothing.
    let config = match workspace.database() {
        Ok(database) => schema::config(database)?.and_then(Result::ok),
        Err(_) => None,
    };
    let providers = config
        .iter()
        .flat_map(|config| schema::entries(config, "providers", "providers"));
    Ok(JsValue::Arr(providers.map(summary).collect()))
}

fn summary(entry: &JsObject) -> JsValue {
    let mut out = JsObject::new();
    for name in SUMMARY {
        if let Some(value) = entry.get(name) {
            out.set(JsString::from_str(name), value.clone());
        }
    }
    JsValue::Obj(out)
}
