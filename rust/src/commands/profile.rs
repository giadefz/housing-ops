//! `profile get` and `profile digest`. Setting writes, so it stays with the TypeScript engine.

use super::{digest, not_ported};
use crate::cli::{Failure, ParsedArgs, object, text};
use crate::jsval::JsValue;
use crate::schema;
use crate::store::{Database, Workspace};

const SYNTAX: &str = "profile get [path] | profile set <path> <json-value> | profile digest";

pub(super) fn run(args: &ParsedArgs, workspace: &Workspace) -> Result<JsValue, Failure> {
    match args.rest.as_slice() {
        [subcommand, ..] if subcommand == "digest" => digest::build(workspace.database()?),
        [subcommand, rest @ ..] if subcommand == "get" => {
            let path = rest.first().filter(|path| !path.is_empty());
            get(workspace.database()?, path.map(String::as_str))
        }
        [subcommand, _, _, ..] if subcommand == "set" => Err(not_ported("profile set")),
        _ => Err(Failure::usage(SYNTAX)),
    }
}

/// The valid profile, which the two reading commands cannot do without.
pub(super) fn required(database: &Database) -> Result<JsValue, Failure> {
    schema::profile(database)?.unwrap_or_else(|| {
        let message = "profile not initialized for member local — run housing-ops init";
        Err(Failure::new("PROFILE_NOT_FOUND", message)
            .hint("run housing-ops init")
            .logged("ProfileNotFoundError"))
    })
}

fn get(database: &Database, path: Option<&str>) -> Result<JsValue, Failure> {
    let mut value = required(database)?;
    for part in path.unwrap_or_default().split('.') {
        if part.is_empty() {
            continue;
        }
        value = member(value, part).ok_or_else(|| {
            let message = format!("profile path not found: {}", path.unwrap_or_default());
            Failure::new("PROFILE_PATH_NOT_FOUND", message).logged("ProfilePathError")
        })?;
    }
    Ok(JsValue::Obj(object([
        ("path", path.map_or(JsValue::Null, text)),
        ("value", value),
    ])))
}

/// An own member of an object, or an index or the length of a list. Unlike the engine,
/// nothing inherited.
fn member(value: JsValue, name: &str) -> Option<JsValue> {
    match value {
        JsValue::Obj(mut members) => members.remove(name),
        JsValue::Arr(items) if name == "length" => Some(JsValue::Num(items.len() as f64)),
        JsValue::Arr(items) => {
            let index = name.parse::<usize>().ok();
            let index = index.filter(|index| index.to_string() == name)?;
            items.into_iter().nth(index)
        }
        _ => None,
    }
}
