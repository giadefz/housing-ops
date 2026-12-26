use std::path::Path;

use housing_ops_rs::cli::{ParsedArgs, parse_args, run};

fn words(line: &str) -> Vec<String> {
    line.split_whitespace().map(str::to_owned).collect()
}

fn parsed(line: &str, command: Option<&str>, flags: &[(&str, Option<&str>)], rest: &str) {
    let flags = flags
        .iter()
        .map(|(name, value)| (name.to_string(), value.map(str::to_owned)))
        .collect();
    let expected = ParsedArgs {
        command: command.map(str::to_owned),
        flags,
        rest: words(rest),
    };
    assert_eq!(parse_args(&words(line)), expected, "{line}");
}

#[test]
fn argv_cases_from_ts_tests_hold() {
    let daft = [("provider", Some("daft"))];
    parsed("scan --provider daft extra", Some("scan"), &daft, "extra");
    let flags = [("dry-run", None), ("limit", Some("5"))];
    parsed("--dry-run --limit=5", None, &flags, "");
    parsed("--force init", None, &[("force", Some("init"))], "");
    let last = [("status", Some("held"))];
    parsed("queue --status let --status=held", Some("queue"), &last, "");
    parsed("queue --limit=", Some("queue"), &[("limit", Some(""))], "");
}

#[test]
fn exit_code_two_only_for_usage_and_unknown_command() {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("no-workspace");
    let cases = [
        ("version", 0),
        ("feed", 2),
        ("offer", 2),
        ("nope", 2),
        ("queue", 1),
        ("queue --limit abc", 1),
        ("scan", 1),
    ];
    for (line, code) in cases {
        assert_eq!(run(words(line), &root).code, code, "{line}");
    }
    assert!(!root.exists());
}
