//! `profile digest`: the profile and what the member's reactions add up to.

use super::{MARKET_STATUSES, USER_STATUSES, count, profile};
use crate::cli::{Failure, object, text};
use crate::clock;
use crate::jsval::{self, JsObject, JsString, JsValue, js_round, number_to_string};
use crate::store::{Database, Kind, MEMBER, corrupt, field};

const SQFT_IN_M2: f64 = 0.092903;
const TOP_FEATURES: usize = 5;

// The SQL of `storage/sqlite/digest.ts`: ties must fall in the order SQLite gives them.
const FAVORITED: &str =
    "(SELECT offer_id FROM interactions WHERE member_id = ? AND action = 'favorited')";
const REJECTED_SQL: &str =
    "SELECT COUNT(*) AS count FROM interactions WHERE member_id = ? AND action = 'rejected'";
const REASONS_SQL: &str = "SELECT reason AS value, COUNT(*) AS n FROM interactions
	WHERE member_id = ? AND action = 'rejected' AND reason IS NOT NULL
	GROUP BY reason ORDER BY n DESC";
const PRICES_SQL: &str = "SELECT o.price AS price FROM offers o
	JOIN decisions d ON d.offer_id = o.id WHERE d.member_id = ?";
const DECIDED_SQL: &str = "SELECT COUNT(*) AS count FROM decisions WHERE member_id = ?";
const VIEWED_SQL: &str =
    "SELECT COUNT(*) AS count FROM interactions WHERE member_id = ? AND action = 'viewed'";

pub(super) fn build(database: &Database) -> Result<JsValue, Failure> {
    let profile = profile::required(database)?;
    let sql = format!(
        "SELECT o.id AS id, o.provider AS provider, o.price AS price, dec.market_status AS status,
		dec.user_status AS user_status, o.fetched_at AS fetched_at,
		d.address AS address, d.size AS size, d.rooms AS rooms, d.layout AS layout
		FROM decisions dec JOIN offers o ON o.id = dec.offer_id
		JOIN dwellings d ON d.id = o.dwelling_id
		WHERE dec.member_id = ? AND o.id IN {FAVORITED}
		ORDER BY o.fetched_at DESC"
    );
    let rows = database.select(&sql, [MEMBER, MEMBER])?;
    let (mut offers, mut liked) = (Vec::new(), Vec::new());
    for row in &rows {
        let offer = summary(row)?;
        let price = offer.get("price");
        liked.push(
            price
                .and_then(amount)
                .ok_or_else(|| corrupt("queue", "price", "no numeric amount"))?,
        );
        offers.push(JsValue::Obj(offer));
    }
    let overall = database.select(PRICES_SQL, [MEMBER])?;
    let overall = overall.iter().filter_map(|row| match row.get("price") {
        Some(JsValue::Str(price)) => jsval::parse(&price.to_lossy())
            .ok()
            .as_ref()
            .and_then(amount),
        _ => None,
    });
    let number = |sql| count(database, sql, [MEMBER]).map(JsValue::Num);
    let favorited = object([
        ("count", JsValue::Num(offers.len() as f64)),
        ("offers", JsValue::Arr(offers)),
    ]);
    let rejected = object([
        ("count", number(REJECTED_SQL)?),
        ("reasons", JsValue::Arr(features(database, REASONS_SQL)?)),
    ]);
    let bands = object([
        ("favorited", price_stats(liked)),
        ("overall", price_stats(overall.collect())),
    ]);
    let top = |expression: &str| {
        let sql = format!(
            "SELECT {expression} AS value, COUNT(*) AS n
			FROM offers o JOIN dwellings d ON d.id = o.dwelling_id
			WHERE o.id IN {FAVORITED} AND {expression} IS NOT NULL
			GROUP BY value ORDER BY n DESC"
        );
        let mut counts = features(database, &sql)?;
        counts.truncate(TOP_FEATURES);
        Ok::<_, Failure>(JsValue::Arr(counts))
    };
    let features = object([
        ("layouts", top("d.layout")?),
        ("bedrooms", top("json_extract(d.rooms, '$.bedrooms')")?),
        ("ber", top("json_extract(d.attributes, '$.ber')")?),
    ]);
    let seen = object([
        ("viewed", number(VIEWED_SQL)?),
        ("total", number(DECIDED_SQL)?),
    ]);
    let stats = object([
        ("favorited", JsValue::Obj(favorited)),
        ("rejected", JsValue::Obj(rejected)),
        ("priceBands", JsValue::Obj(bands)),
        ("topFeatures", JsValue::Obj(features)),
        ("seen", JsValue::Obj(seen)),
    ]);
    Ok(JsValue::Obj(object([
        ("profile", profile),
        ("stats", JsValue::Obj(stats)),
        ("generatedAt", text(&clock::now())),
    ])))
}

/// The numeric `amount` of a price.
fn amount(price: &JsValue) -> Option<f64> {
    match price {
        JsValue::Obj(price) => match price.get("amount") {
            Some(JsValue::Num(amount)) => Some(*amount),
            _ => None,
        },
        _ => None,
    }
}

/// Lowest, median and highest price, or null without any.
fn price_stats(mut prices: Vec<f64>) -> JsValue {
    prices.sort_by(f64::total_cmp);
    let (Some(&min), Some(&max)) = (prices.first(), prices.last()) else {
        return JsValue::Null;
    };
    let middle = prices.len() / 2;
    let median = if prices.len() % 2 == 1 {
        prices[middle]
    } else {
        (prices[middle - 1] + prices[middle]) / 2.0
    };
    JsValue::Obj(object([
        ("min", JsValue::Num(min)),
        ("median", JsValue::Num(median)),
        ("max", JsValue::Num(max)),
    ]))
}

/// `{value, count}` for each group, the value as `String(value)` writes it.
fn features(database: &Database, sql: &str) -> Result<Vec<JsValue>, Failure> {
    let rows = database.select(sql, [MEMBER])?;
    let feature = |row: &JsObject| {
        let value = match row.get("value") {
            Some(JsValue::Str(value)) => JsValue::Str(value.clone()),
            Some(JsValue::Num(value)) => text(&number_to_string(*value)),
            _ => return Err(corrupt("digest", "value", "neither text nor number")),
        };
        let count = row.get("n").cloned().unwrap_or(JsValue::Null);
        Ok(JsValue::Obj(object([("value", value), ("count", count)])))
    };
    rows.iter().map(feature).collect()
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

/// The summary `queue` prints for a row; its function is private to that module.
fn summary(row: &JsObject) -> Result<JsObject, Failure> {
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
