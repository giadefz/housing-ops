//! A strict reader for `instance.yml`: the shapes `init` writes and little more. It may
//! refuse a file the TypeScript engine accepts, never the other way round.

use std::fs;
use std::path::Path;

use crate::cli::Failure;

const KEYS: [&str; 5] = ["version", "name", "country", "market", "interfaces"];
/// Plain words that YAML reads as null or boolean.
const TYPED: [&str; 9] = [
    "null", "Null", "NULL", "true", "True", "TRUE", "false", "False", "FALSE",
];

/// Refuses an invalid file, and one that does not enable the command line.
pub(crate) fn check(root: &Path) -> Result<(), Failure> {
    let file = root.join("instance.yml");
    if !file.exists() {
        return Ok(());
    }
    let bytes = fs::read(&file).map_err(Failure::internal)?;
    let interfaces = read(&String::from_utf8_lossy(&bytes)).map_err(|reason| {
        let message = format!("invalid config: instance.yml: {reason}");
        Failure::new("CONFIG_ERROR", message)
            .hint("run housing-ops validate")
            .logged("ConfigError")
    })?;
    let enabled = interfaces.iter().any(|name| name == "cli");
    enabled.then_some(()).ok_or_else(|| {
        let message = "interface cli is not enabled in instance.yml";
        Failure::new("INTERFACE_DISABLED", message)
            .hint("enable it in instance.yml")
            .logged("InterfaceDisabledError")
    })
}

/// The enabled interfaces of a valid file.
fn read(text: &str) -> Result<Vec<String>, String> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut seen = Vec::new();
    let mut interfaces = Vec::new();
    // Set while a block list may follow `interfaces:`; holds the indent of its items.
    let mut list: Option<Option<usize>> = None;
    for line in text.split('\n') {
        let line = line.strip_suffix('\r').unwrap_or(line);
        let odd =
            |c: char| c.is_control() || "\u{2028}\u{2029}\u{feff}\u{fffe}\u{ffff}".contains(c);
        if line.contains(odd) {
            return Err("tab or control character".into());
        }
        let body = line.trim_start_matches(' ');
        if body.is_empty() || body.starts_with('#') {
            continue;
        }
        let indent = line.len() - body.len();
        if let (Some(item), Some(first)) = (body.strip_prefix("- "), &mut list) {
            if *first.get_or_insert(indent) != indent {
                return Err("uneven list indentation".into());
            }
            interfaces.push(string(item)?);
            continue;
        }
        let entry = body.split_once(':').filter(|_| indent == 0);
        let Some((key, value)) = entry.filter(|(_, v)| v.is_empty() || v.starts_with(' ')) else {
            return Err("expected `key: value` with no indentation".into());
        };
        if !KEYS.contains(&key) || seen.contains(&key) {
            return Err(format!("unknown or repeated key {key}"));
        }
        seen.push(key);
        list = None;
        match key {
            "version" if bare(value) != "1" => return Err("version must be 1".into()),
            "name" | "country" => drop(string(value)?),
            "market" if !["rent", "buy"].contains(&string(value)?.as_str()) => {
                return Err("market must be rent or buy".into());
            }
            "interfaces" if bare(value).is_empty() => list = Some(None),
            "interfaces" => {
                let inside = bare(value)
                    .strip_prefix('[')
                    .and_then(|v| v.strip_suffix(']'));
                for item in inside.ok_or("interfaces must be a list")?.split(',') {
                    interfaces.push(string(item.trim_matches(' '))?);
                }
            }
            _ => {}
        }
    }
    if let Some(key) = KEYS[..4].iter().find(|key| !seen.contains(key)) {
        return Err(format!("missing key {key}"));
    }
    if !seen.contains(&"interfaces") {
        return Ok(vec!["cli".into()]);
    }
    let known = |name: &String| ["cli", "http", "mcp"].contains(&name.as_str());
    if interfaces.is_empty() || !interfaces.iter().all(known) {
        return Err("interfaces must list cli, http or mcp".into());
    }
    Ok(interfaces)
}

/// The text before a comment, without the spaces around it.
fn bare(text: &str) -> &str {
    let text = text.trim_start_matches(' ');
    let comment = if text.starts_with('#') {
        Some(0)
    } else {
        text.find(" #")
    };
    text[..comment.unwrap_or(text.len())].trim_end_matches(' ')
}

/// One string on one line: quoted, or plain and starting with a letter.
fn string(text: &str) -> Result<String, String> {
    let text = text.trim_start_matches(' ');
    let refused = || Err(format!("cannot read {text}: write a one-line string"));
    let Some(quote @ ('\'' | '"')) = text.chars().next() else {
        let plain = bare(text);
        let other = !plain.starts_with(char::is_alphabetic) || TYPED.contains(&plain);
        if other || plain.contains(": ") || plain.ends_with(':') {
            return refused();
        }
        return Ok(plain.to_owned());
    };
    let inside = &text[1..];
    // Hiding the pairs that stand for one single quote leaves the closing quote.
    let Some(end) = inside.replace("''", "\0\0").find(quote) else {
        return refused();
    };
    let (body, after) = (&inside[..end], &inside[end + 1..]);
    let clean = after.is_empty() || (after.starts_with(' ') && bare(after).is_empty());
    let escaped = quote == '"' && body.contains('\\');
    if !clean || escaped || body.is_empty() {
        return refused();
    }
    Ok(match quote {
        '\'' => body.replace("''", "'"),
        _ => body.to_owned(),
    })
}
