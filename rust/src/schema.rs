//! The stored config and profile, normalized as the engine's zod schemas do it: listed
//! members in schema order, defaults applied, other members kept at the end or dropped.

use rusqlite::{Params, params_from_iter};

use crate::cli::Failure;
use crate::jsval::{self, JsObject, JsString, JsValue};
use crate::store::{Database, Kind, MEMBER, corrupt, field};

const MAX_SAFE_INTEGER: f64 = 9_007_199_254_740_991.0;

enum Shape {
    /// Any string.
    Any,
    /// A string that is not empty.
    Text,
    Bool,
    /// One of the words, separated by spaces.
    Word(&'static str),
    /// The number 1.
    One,
    Positive,
    /// A safe integer no smaller than this.
    Integer(f64),
    /// A list with at least this many items.
    List(&'static Shape, usize),
    /// Strings under any name.
    Record,
    Closed(&'static [Field]),
    /// Members that are not listed stay, after the listed ones.
    Open(&'static [Field]),
}

enum Presence {
    Required,
    Optional,
    /// The JSON text of the value that stands for an absent member.
    Default(&'static str),
}

struct Field(&'static str, Shape, Presence);

use Presence::{Default, Optional, Required};
use Shape::{Any, Bool, Closed, Integer, List, One, Open, Positive, Record, Text, Word};

const TEXTS: Shape = List(&Any, 0);
const ENABLED: Field = Field("enabled", Bool, Default("true"));
const VERSION: Field = Field("version", One, Required);
const ARGS: Field = Field("args", TEXTS, Default("[]"));
const ENV: Field = Field("env", Record, Default("{}"));
const TIMEOUT: Field = Field("timeoutMs", Integer(1.0), Optional);

const STAGE: Shape = Closed(&[
    Field("id", Text, Required),
    ENABLED,
    Field("missing", Word("skip fail"), Default("\"skip\"")),
]);
const PROVIDER: Shape = Closed(&[
    Field("id", Text, Required),
    Field("type", Word("process"), Required),
    Field("country", Text, Required),
    Field("markets", List(&Word("rent buy"), 1), Required),
    ENABLED,
    Field("command", Text, Required),
    ARGS,
    ENV,
    Field("output", Word("jsonl json"), Default("\"jsonl\"")),
    TIMEOUT,
]);
const EVENTS: &str = "offer.passed offer.screened offer.shortlisted offer.closed offer.updated";
const PUBLISHER: Shape = Closed(&[
    Field("id", Text, Required),
    Field("type", Word("process"), Required),
    ENABLED,
    Field("events", List(&Word(EVENTS), 1), Required),
    Field("command", Text, Required),
    ARGS,
    ENV,
    TIMEOUT,
]);
const PIPELINE: Shape = Open(&[VERSION, Field("filters", List(&STAGE, 0), Default("[]"))]);
const PROVIDERS: Shape = Open(&[
    VERSION,
    Field("providers", List(&PROVIDER, 0), Default("[]")),
]);
const PUBLISHERS: Shape = Open(&[
    VERSION,
    Field("publishers", List(&PUBLISHER, 0), Default("[]")),
]);
const CONFIG: Shape = Closed(&[
    Field("pipeline", PIPELINE, Required),
    Field("providers", PROVIDERS, Required),
    Field("publishers", PUBLISHERS, Required),
]);

const BUDGET: Shape = Closed(&[
    Field("max", Positive, Required),
    Field("currency", Text, Required),
    Field("min", Positive, Optional),
]);
const BEDROOMS: Shape = Closed(&[
    Field("min", Integer(0.0), Optional),
    Field("max", Integer(0.0), Optional),
]);
const FEED: Shape = Closed(&[
    Field("target", Integer(1.0), Default("50")),
    Field("batch", Integer(1.0), Default("100")),
]);
const LAYOUTS: &str = "apartment penthouse studio duplex terrace house other";
const PROFILE: Shape = Open(&[
    Field("market", Word("rent buy"), Required),
    Field("country", Text, Required),
    Field("budget", BUDGET, Required),
    Field("areas", TEXTS, Default("[]")),
    Field("layouts", List(&Word(LAYOUTS), 0), Optional),
    Field("bedrooms", BEDROOMS, Optional),
    Field("minSizeM2", Positive, Optional),
    Field("dealBreakers", TEXTS, Optional),
    Field("notes", Any, Optional),
    Field("gate", Bool, Default("true")),
    Field("recheckHours", Positive, Default("48")),
    Field("feed", FEED, Optional),
]);

/// A stored document: no row, a valid document, or why the row is corrupt.
pub(crate) type Stored = Option<Result<JsValue, Failure>>;

pub(crate) fn config(database: &Database) -> Result<Stored, Failure> {
    let sql = "SELECT CAST(document AS TEXT) AS document FROM config WHERE id = 1";
    stored(database, sql, [], ["config", "document"], &CONFIG)
}

/// The profile of the only member the command line acts as.
pub(crate) fn profile(database: &Database) -> Result<Stored, Failure> {
    let sql = "SELECT CAST(profile AS TEXT) AS profile FROM member_profiles WHERE member_id = ?";
    let names = ["member_profiles", "profile"];
    stored(database, sql, params_from_iter([MEMBER]), names, &PROFILE)
}

fn stored(
    database: &Database,
    sql: &str,
    params: impl Params,
    [table, column]: [&str; 2],
    shape: &Shape,
) -> Result<Stored, Failure> {
    let rows = database.select(sql, params)?;
    Ok(rows.first().map(|row| {
        let document = field(row, table, column, &Kind::Json)?.unwrap_or(JsValue::Null);
        normalize(document, shape, column).map_err(|reason| corrupt(table, column, reason))
    }))
}

/// `at` names the value in the message of the first thing that is wrong.
fn normalize(value: JsValue, shape: &Shape, at: &str) -> Result<JsValue, String> {
    let wrong = |what: &str| Err(format!("{at}: expected {what}"));
    match (shape, value) {
        (Any, value @ JsValue::Str(_)) | (Bool, value @ JsValue::Bool(_)) => Ok(value),
        (Text, JsValue::Str(s)) if s != JsString::default() => Ok(JsValue::Str(s)),
        (Word(words), JsValue::Str(s)) if words.split(' ').any(|w| s.as_str() == Some(w)) => {
            Ok(JsValue::Str(s))
        }
        (One, JsValue::Num(n)) if n == 1.0 => Ok(JsValue::Num(n)),
        (Positive, JsValue::Num(n)) if n > 0.0 && n.is_finite() => Ok(JsValue::Num(n)),
        (Integer(min), JsValue::Num(n))
            if n.fract() == 0.0 && (*min..=MAX_SAFE_INTEGER).contains(&n) =>
        {
            Ok(JsValue::Num(n))
        }
        (List(item, min), JsValue::Arr(items)) if items.len() >= *min => {
            let items = items.into_iter().map(|value| normalize(value, item, at));
            items.collect::<Result<_, _>>().map(JsValue::Arr)
        }
        (Record, JsValue::Obj(mut members)) => {
            members.remove("__proto__");
            if members.iter().all(|(_, v)| matches!(v, JsValue::Str(_))) {
                Ok(JsValue::Obj(members))
            } else {
                wrong("strings")
            }
        }
        (Closed(fields), JsValue::Obj(mut members)) => {
            object(&mut members, fields, at).map(JsValue::Obj)
        }
        (Open(fields), JsValue::Obj(mut members)) => {
            let mut out = object(&mut members, fields, at)?;
            members.remove("__proto__");
            for (name, value) in members.iter() {
                out.set(name.clone(), value.clone());
            }
            Ok(JsValue::Obj(out))
        }
        (Any | Text, _) => wrong("a string"),
        (Bool, _) => wrong("a boolean"),
        (Word(words), _) => wrong(&format!("one of {words}")),
        (One, _) => wrong("1"),
        (Positive, _) => wrong("a positive number"),
        (Integer(min), _) => wrong(&format!("a safe integer from {min}")),
        (List(_, min), _) => wrong(&format!("a list of at least {min}")),
        (Record | Closed(_) | Open(_), _) => wrong("an object"),
    }
}

/// Moves the listed members out of `members`, in the order of the schema.
fn object(members: &mut JsObject, fields: &[Field], at: &str) -> Result<JsObject, String> {
    let mut out = JsObject::new();
    for Field(name, shape, presence) in fields {
        let at = format!("{at}.{name}");
        let value = match (members.remove(name), presence) {
            (Some(value), _) => normalize(value, shape, &at)?,
            (None, Required) => return Err(format!("{at}: missing")),
            (None, Optional) => continue,
            (None, Default(json)) => jsval::parse(json).map_err(|error| error.to_string())?,
        };
        out.set(JsString::from_str(name), value);
    }
    Ok(out)
}

/// The objects in `config.<file>.<list>`.
pub(crate) fn entries<'a>(
    config: &'a JsValue,
    file: &str,
    list: &str,
) -> impl Iterator<Item = &'a JsObject> {
    let member = |value: &'a JsValue, name: &str| match value {
        JsValue::Obj(object) => object.get(name),
        _ => None,
    };
    let items = member(config, file).and_then(|file| member(file, list));
    let items = match items {
        Some(JsValue::Arr(items)) => items.as_slice(),
        _ => &[],
    };
    items.iter().filter_map(|item| match item {
        JsValue::Obj(object) => Some(object),
        _ => None,
    })
}
