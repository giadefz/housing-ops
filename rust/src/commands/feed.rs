//! `feed status`. Filling and emptying write, so they stay with the TypeScript engine.

use super::{count, not_ported};
use crate::cli::{Failure, ParsedArgs, object};
use crate::jsval::JsValue;
use crate::store::{MEMBER, Workspace};

const TOTAL_SQL: &str = "SELECT COUNT(*) AS count FROM feed WHERE member_id = ?";
const UNJUDGED_SQL: &str = "SELECT COUNT(*) AS count FROM feed f
	LEFT JOIN decisions d
		ON d.member_id = f.member_id AND d.offer_id = f.offer_id
	WHERE f.member_id = ? AND d.market_status IS NULL";

pub(super) fn run(args: &ParsedArgs, workspace: &Workspace) -> Result<JsValue, Failure> {
    match args.rest.first().map(String::as_str) {
        Some("status") => {}
        Some(word @ ("fill" | "empty")) => return Err(not_ported(&format!("feed {word}"))),
        _ => return Err(Failure::usage("feed <status|fill|empty>")),
    }
    let database = workspace.database()?;
    let total = count(database, TOTAL_SQL, [MEMBER])?;
    let unjudged = count(database, UNJUDGED_SQL, [MEMBER])?;
    Ok(JsValue::Obj(object([
        ("total", JsValue::Num(total)),
        ("unjudged", JsValue::Num(unjudged)),
        ("judged", JsValue::Num(total - unjudged)),
    ])))
}
