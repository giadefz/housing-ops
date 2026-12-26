//! Checks `jsval` against vectors written by Node (`vectors/gen.mjs`).

use housing_ops_rs::jsval::{
    JsString, JsValue, js_round, number_from_str, number_to_string, parse, stringify,
};

const JSON: &str = include_str!("../vectors/json.tsv");
const NUMBERS: &str = include_str!("../vectors/numbers.tsv");
const ROUND: &str = include_str!("../vectors/round.tsv");
const STRINGS: &str = include_str!("../vectors/strings.tsv");

fn rows(file: &str) -> impl Iterator<Item = Vec<&str>> {
    file.lines().map(|line| line.split('\t').collect())
}

fn text(hex: &str) -> String {
    let byte = |i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap();
    String::from_utf8((0..hex.len()).step_by(2).map(byte).collect()).unwrap()
}

fn double(hex: &str) -> f64 {
    f64::from_bits(u64::from_str_radix(hex, 16).unwrap())
}

/// Same bits, so that the two zeros differ; any NaN matches NaN.
fn same(got: f64, want: f64) -> bool {
    got.to_bits() == want.to_bits() || (got.is_nan() && want.is_nan())
}

fn compact(input: &str) -> String {
    stringify(&parse(input).unwrap(), 0)
}

#[test]
fn json_roundtrip_matches_node_vectors() {
    let mut count = 0;
    for row in rows(JSON).filter(|row| row.len() == 3) {
        let input = text(row[0]);
        let value = parse(&input).unwrap_or_else(|error| panic!("{input:?}: {error}"));
        assert_eq!(stringify(&value, 2), text(row[1]), "{input:?}");
        assert_eq!(stringify(&value, 0), text(row[2]), "{input:?}");
        count += 1;
    }
    assert!(count >= 200, "{count}");
}

#[test]
fn rejects_what_json_parse_rejects() {
    let mut count = 0;
    for row in rows(JSON).filter(|row| row[1] == "ERR") {
        let input = text(row[0]);
        assert!(parse(&input).is_err(), "{input:?}");
        count += 1;
    }
    assert!(count >= 100, "{count}");
}

#[test]
fn numbers_format_like_ecmascript() {
    for row in rows(NUMBERS) {
        assert_eq!(number_to_string(double(row[0])), text(row[1]), "{}", row[0]);
    }
    assert!(rows(NUMBERS).count() >= 3000);
}

#[test]
fn number_from_str_matches_js_number() {
    for row in rows(STRINGS) {
        let input = text(row[0]);
        let got = number_from_str(&input);
        assert!(same(got, double(row[1])), "{input:?} gave {got}");
    }
    assert!(rows(STRINGS).count() >= 200);
}

#[test]
fn js_round_matches_math_round() {
    for row in rows(ROUND) {
        let got = js_round(double(row[0]));
        assert!(same(got, double(row[1])), "{} gave {got}", row[0]);
    }
    assert!(rows(ROUND).count() >= 300);
}

#[test]
fn integer_keys_come_first_ascending() {
    let input = r#"{"b":1,"10":1,"4294967295":1,"2":1,"01":1,"4294967294":1,"0":1}"#;
    let sorted = r#"{"0":1,"2":1,"10":1,"4294967294":1,"b":1,"4294967295":1,"01":1}"#;
    assert_eq!(compact(input), sorted);
}

#[test]
fn duplicate_key_keeps_first_position_last_value() {
    let Ok(JsValue::Obj(mut object)) = parse(r#"{"a":1,"b":2,"a":3}"#) else {
        panic!("not an object");
    };
    let show = |object: &_| stringify(&JsValue::Obj(Clone::clone(object)), 0);
    assert_eq!(show(&object), r#"{"a":3,"b":2}"#);
    assert_eq!(object.remove("a"), Some(JsValue::Num(3.0)));
    assert_eq!(object.remove("a"), None);
    assert_eq!(object.get("a"), None);
    object.set(JsString::from_str("a"), JsValue::Null);
    assert_eq!(show(&object), r#"{"b":2,"a":null}"#);
    assert_eq!(object.get("b"), Some(&JsValue::Num(2.0)));
}

#[test]
fn lone_surrogate_survives_roundtrip() {
    for (input, written, lossy) in [
        (r#""\uD83D""#, r#""\ud83d""#, "\u{fffd}"),
        (r#""\ud83d\ude00""#, "\"😀\"", "😀"),
        (r#""\ude00\ud83d""#, r#""\ude00\ud83d""#, "\u{fffd}\u{fffd}"),
        (r#""\ud83d\ud83d\ude00""#, r#""\ud83d😀""#, "\u{fffd}😀"),
        (r#""a\udbffz""#, r#""a\udbffz""#, "a\u{fffd}z"),
    ] {
        let Ok(JsValue::Str(string)) = parse(input) else {
            panic!("{input} is not a string");
        };
        assert_eq!(string.to_lossy(), lossy, "{input}");
        assert_eq!(
            string.as_str(),
            (!lossy.contains('\u{fffd}')).then_some(lossy)
        );
        assert_eq!(stringify(&JsValue::Str(string), 0), written, "{input}");
    }
    assert_eq!(compact(r#"{"\udc00":1}"#), r#"{"\udc00":1}"#);
}

#[test]
fn depth_300_is_accepted() {
    // Reading and writing must fit in 1 MiB, the main thread stack on Windows.
    let run = || {
        for depth in [300, 512] {
            let arrays = "[".repeat(depth) + &"]".repeat(depth);
            let objects = "{\"a\":".repeat(depth) + "1" + &"}".repeat(depth);
            assert_eq!(compact(&arrays), arrays);
            assert_eq!(compact(&objects), objects);
            let value = parse(&objects).unwrap();
            assert_eq!(compact(&stringify(&value, 2)), objects);
        }
        assert!(parse(&("[".repeat(513) + &"]".repeat(513))).is_err());
        assert!(parse(&"[".repeat(1000)).is_err());
        assert!(parse(&"{\"a\":".repeat(100_000)).is_err());
    };
    let small = std::thread::Builder::new().stack_size(1 << 20);
    small.spawn(run).unwrap().join().unwrap();
}
