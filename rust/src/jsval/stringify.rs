use std::fmt::Write;

use super::{JsString, JsValue, number_to_string};

/// `JSON.stringify(value, null, indent)`; an indent of 0 gives the compact form.
pub fn stringify(value: &JsValue, indent: usize) -> String {
    let mut out = String::new();
    write_value(&mut out, value, indent.min(10), 0);
    out
}

fn write_value(out: &mut String, value: &JsValue, indent: usize, level: usize) {
    match value {
        JsValue::Null => out.push_str("null"),
        JsValue::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        JsValue::Num(n) if n.is_finite() => out.push_str(&number_to_string(*n)),
        JsValue::Num(_) => out.push_str("null"),
        JsValue::Str(s) => write_string(out, s),
        JsValue::Arr(items) => {
            write_list(out, ['[', ']'], indent, level, items.iter(), |out, item| {
                write_value(out, item, indent, level + 1);
            });
        }
        JsValue::Obj(object) => {
            let members = object.iter();
            write_list(
                out,
                ['{', '}'],
                indent,
                level,
                members,
                |out, (key, item)| {
                    write_string(out, key);
                    out.push_str(if indent == 0 { ":" } else { ": " });
                    write_value(out, item, indent, level + 1);
                },
            );
        }
    }
}

fn write_list<T>(
    out: &mut String,
    [open, close]: [char; 2],
    indent: usize,
    level: usize,
    items: impl Iterator<Item = T>,
    mut write_item: impl FnMut(&mut String, T),
) {
    out.push(open);
    let mut empty = true;
    for item in items {
        if !empty {
            out.push(',');
        }
        empty = false;
        new_line(out, indent, level + 1);
        write_item(out, item);
    }
    if !empty {
        new_line(out, indent, level);
    }
    out.push(close);
}

fn new_line(out: &mut String, indent: usize, level: usize) {
    if indent > 0 {
        out.push('\n');
        out.extend(std::iter::repeat_n(' ', indent * level));
    }
}

fn write_string(out: &mut String, text: &JsString) {
    out.push('"');
    for (run, surrogate) in text.runs() {
        for c in run.chars() {
            match c {
                '"' => out.push_str("\\\""),
                '\\' => out.push_str("\\\\"),
                '\u{8}' => out.push_str("\\b"),
                '\t' => out.push_str("\\t"),
                '\n' => out.push_str("\\n"),
                '\u{c}' => out.push_str("\\f"),
                '\r' => out.push_str("\\r"),
                c if c < ' ' => write_unit(out, c as u16),
                c => out.push(c),
            }
        }
        if let Some(unit) = surrogate {
            write_unit(out, unit);
        }
    }
    out.push('"');
}

fn write_unit(out: &mut String, unit: u16) {
    // Writing into a `String` cannot fail.
    let _ = write!(out, "\\u{unit:04x}");
}
