//! `queue`: one page of a queue view, and how many offers the view holds.

use super::{MARKET_STATUSES, USER_STATUSES, count};
use crate::cli::{Failure, ParsedArgs, object, text};
use crate::jsval::{JsObject, JsString, JsValue, js_round, number_from_str};
use crate::store::{Kind, MEMBER, Workspace, corrupt, field};

const MAX_SAFE_INTEGER: f64 = 9_007_199_254_740_991.0;
const SQFT_IN_M2: f64 = 0.092903;

// The SQL of `storage/sqlite/queue.ts`: ties must fall in the same order.
const SUMMARY_SQL: &str = "SELECT o.id AS id, o.provider AS provider, o.price AS price,
	dec.market_status AS status, COALESCE(dec.user_status, 'none') AS user_status,
	o.fetched_at AS fetched_at,
	d.address AS address, d.size AS size, d.rooms AS rooms, d.layout AS layout ";
const TO_EVALUATE_SQL: &str = "FROM feed f
	JOIN offers o ON o.id = f.offer_id
	JOIN dwellings d ON d.id = o.dwelling_id
	LEFT JOIN decisions dec
		ON dec.member_id = f.member_id AND dec.offer_id = f.offer_id
	WHERE f.member_id = ? AND f.state = 'to-evaluate' AND dec.market_status IS NULL
	ORDER BY f.added_at DESC, f.offer_id DESC LIMIT ?";
const JUDGED_SQL: &str = "FROM decisions dec JOIN offers o ON o.id = dec.offer_id
	JOIN dwellings d ON d.id = o.dwelling_id
	WHERE dec.member_id = ? AND dec.market_status = ?
	ORDER BY o.fetched_at, o.id LIMIT ?";
const COUNT_TO_EVALUATE_SQL: &str = "SELECT COUNT(*) AS count FROM feed f
	LEFT JOIN decisions dec
		ON dec.member_id = f.member_id AND dec.offer_id = f.offer_id
	WHERE f.member_id = ? AND f.state = 'to-evaluate' AND dec.market_status IS NULL";
const COUNT_JUDGED_SQL: &str =
    "SELECT COUNT(*) AS count FROM decisions WHERE member_id = ? AND market_status = ?";

pub(super) fn list(args: &ParsedArgs, workspace: &Workspace) -> Result<JsValue, Failure> {
    let invalid = |rule: &str| Failure::new("VALIDATION", format!("invalid queue request: {rule}"));
    let view = args.value("status").unwrap_or("to-evaluate");
    if view != "to-evaluate" && !MARKET_STATUSES.split(' ').any(|status| status == view) {
        return Err(invalid("--status is not a queue view"));
    }
    let limit = args.value("limit").map_or(20.0, number_from_str);
    if !(1.0..=MAX_SAFE_INTEGER).contains(&limit) || limit.fract() != 0.0 {
        return Err(invalid("--limit must be a positive integer"));
    }
    let limit = limit as i64;
    let database = workspace.database()?;
    let (rows, total) = if view == "to-evaluate" {
        (
            database.select(&format!("{SUMMARY_SQL}{TO_EVALUATE_SQL}"), (MEMBER, limit))?,
            count(database, COUNT_TO_EVALUATE_SQL, [MEMBER])?,
        )
    } else {
        (
            database.select(&format!("{SUMMARY_SQL}{JUDGED_SQL}"), (MEMBER, view, limit))?,
            count(database, COUNT_JUDGED_SQL, [MEMBER, view])?,
        )
    };
    let offers = rows.iter().map(|row| summary(row).map(JsValue::Obj));
    let offers = offers.collect::<Result<_, _>>()?;
    Ok(JsValue::Obj(object([
        ("offers", JsValue::Arr(offers)),
        ("total", JsValue::Num(total)),
    ])))
}

/// JavaScript's `value.name`: it throws on null and finds nothing on other non-objects.
fn property(value: &JsValue, name: &str) -> Result<Option<JsValue>, Failure> {
    match value {
        JsValue::Null => Err(corrupt("queue", name, "read from null")),
        JsValue::Obj(object) => Ok(object.get(name).cloned()),
        _ => Ok(None),
    }
}

fn square_meters(size: &JsValue) -> Result<f64, Failure> {
    let value = match property(size, "value")? {
        Some(JsValue::Num(n)) => n,
        // An infinite size is stored as null, which JavaScript counts as zero.
        Some(JsValue::Null) => 0.0,
        None => f64::NAN,
        Some(_) => return Err(corrupt("queue", "size", "not a number")),
    };
    let metric = property(size, "unit")? == Some(text("m2"));
    Ok(if metric { value } else { value * SQFT_IN_M2 })
}

/// The compact offer that `queue` and `profile digest` print.
pub(super) fn summary(row: &JsObject) -> Result<JsObject, Failure> {
    let column = |name, kind| field(row, "queue", name, &kind);
    let json = |name| column(name, Kind::Nullable(&Kind::Json));
    let required = |name| column(name, Kind::Json).map(|value| value.unwrap_or(JsValue::Null));
    let mut out = JsObject::new();
    let set = |out: &mut JsObject, name, value: Option<JsValue>| {
        if let Some(value) = value {
            out.set(JsString::from_str(name), value);
        }
    };
    set(&mut out, "id", column("id", Kind::Text)?);
    set(&mut out, "provider", column("provider", Kind::Text)?);
    let price = required("price")?;
    let mut money = JsObject::new();
    for name in ["amount", "currency"] {
        set(&mut money, name, property(&price, name)?);
    }
    set(&mut out, "price", Some(JsValue::Obj(money)));
    let address = required("address")?;
    set(&mut out, "addressShort", property(&address, "freeText")?);
    if let Some(rooms) = json("rooms")?.filter(|rooms| *rooms != JsValue::Null) {
        set(&mut out, "bedrooms", property(&rooms, "bedrooms")?);
    }
    if let Some(size) = json("size")? {
        let meters = js_round(square_meters(&size)?);
        set(&mut out, "sizeM2", Some(JsValue::Num(meters)));
    }
    let status = Kind::Nullable(&Kind::OneOf(MARKET_STATUSES));
    set(&mut out, "layout", column("layout", Kind::Text)?);
    let user = column("user_status", Kind::OneOf(USER_STATUSES))?;
    set(&mut out, "userStatus", user);
    set(&mut out, "fetchedAt", column("fetched_at", Kind::Text)?);
    set(&mut out, "marketStatus", column("status", status)?);
    Ok(out)
}
