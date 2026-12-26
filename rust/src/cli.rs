//! Start-up gates, arguments and the JSON envelope, as the TypeScript CLI does them.

use std::collections::HashMap;
use std::path::Path;

use crate::jsval::{JsObject, JsString, JsValue, stringify};
use crate::store::Workspace;
use crate::{commands, instance, warnings};

/// What one command line prints and returns.
pub struct Output {
    pub stdout: String,
    pub stderr: Vec<String>,
    pub code: u8,
}

/// An error envelope. A `name` also leaves one line on stderr.
#[derive(Debug)]
pub(crate) struct Failure {
    code: &'static str,
    message: String,
    hint: Option<&'static str>,
    name: Option<&'static str>,
}

impl Failure {
    pub(crate) fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            hint: None,
            name: None,
        }
    }

    pub(crate) fn hint(mut self, hint: &'static str) -> Self {
        self.hint = Some(hint);
        self
    }

    pub(crate) fn logged(mut self, name: &'static str) -> Self {
        self.name = Some(name);
        self
    }

    pub(crate) fn internal(message: impl ToString) -> Self {
        Self::new("INTERNAL_ERROR", message.to_string()).logged("Error")
    }

    pub(crate) fn usage(syntax: &str) -> Self {
        Self::new("USAGE", format!("usage: housing-ops {syntax}"))
    }
}

/// Command line split into command, flags and the other words.
#[derive(Debug, Default, PartialEq)]
pub struct ParsedArgs {
    pub command: Option<String>,
    /// `None` is a bare `--flag`.
    pub flags: HashMap<String, Option<String>>,
    pub rest: Vec<String>,
}

impl ParsedArgs {
    /// The value of a flag, when it has a non-empty one.
    pub(crate) fn value(&self, flag: &str) -> Option<&str> {
        let value = self.flags.get(flag)?.as_deref();
        value.filter(|text| !text.is_empty())
    }
}

/// `tokens` are the arguments after the program name.
pub fn parse_args(tokens: &[String]) -> ParsedArgs {
    let mut attached: Vec<String> = Vec::new();
    for token in tokens {
        match attached.last_mut() {
            // A bare option takes the word after it.
            Some(last)
                if last.starts_with("--") && !last.contains('=') && !token.starts_with("--") =>
            {
                last.push('=');
                last.push_str(token);
            }
            _ => attached.push(token.clone()),
        }
    }
    let mut args = ParsedArgs::default();
    for token in attached {
        if let Some(option) = token.strip_prefix("--") {
            let (name, value) = match option.split_once('=') {
                Some((name, value)) => (name, Some(value.to_owned())),
                None => (option, None),
            };
            args.flags.insert(name.to_owned(), value);
        } else if args.command.is_none() {
            args.command = Some(token);
        } else {
            args.rest.push(token);
        }
    }
    args
}

pub fn run(argv: Vec<String>, root: &Path) -> Output {
    let mut stderr = Vec::new();
    let result = answer(&argv, root, &mut stderr);
    finish(result, stderr)
}

/// What to print when the command itself died.
pub fn crashed() -> Output {
    finish(Err(Failure::internal("the command crashed")), Vec::new())
}

fn answer(argv: &[String], root: &Path, stderr: &mut Vec<String>) -> Result<JsValue, Failure> {
    // Both gates stand in front of every command, `help` and unknown ones included.
    instance::check(root)?;
    let workspace = Workspace::open(root)?;
    if root.join("config").join("extensions.yml").exists() {
        let warning = "config/extensions.yml is not read: local filters are not loaded";
        stderr.push(format!("housing-ops: warning: {warning}"));
    }
    for warning in warnings::profile_gaps(&workspace) {
        stderr.push(format!("housing-ops: warning: {warning}"));
    }
    let args = parse_args(argv);
    match args.command.as_deref() {
        None | Some("help") => Ok(commands::help()),
        _ if args.flags.get("help") == Some(&None) => Ok(commands::help()),
        Some(command) => commands::dispatch(command, &args, &workspace),
    }
}

fn finish(result: Result<JsValue, Failure>, mut stderr: Vec<String>) -> Output {
    let ok = result.is_ok();
    let (body, code) = match result {
        Ok(data) => (("data", data), 0),
        Err(failure) => {
            if let Some(name) = failure.name {
                let line = format!("housing-ops: {name}: {}", failure.message);
                stderr.push(line.replace(['\r', '\n'], " "));
            }
            let code = match failure.code {
                "USAGE" | "UNKNOWN_COMMAND" => 2,
                _ => 1,
            };
            let mut error = object([
                ("code", text(failure.code)),
                ("message", text(&failure.message)),
            ]);
            if let Some(hint) = failure.hint {
                error.set(JsString::from_str("hint"), text(hint));
            }
            (("error", JsValue::Obj(error)), code)
        }
    };
    let envelope = object([
        ("ok", JsValue::Bool(ok)),
        ("version", JsValue::Num(2.0)),
        body,
    ]);
    Output {
        stdout: stringify(&JsValue::Obj(envelope), 2) + "\n",
        stderr,
        code,
    }
}

pub(crate) fn text(value: &str) -> JsValue {
    JsValue::Str(JsString::from_str(value))
}

pub(crate) fn object<const N: usize>(members: [(&str, JsValue); N]) -> JsObject {
    let mut object = JsObject::new();
    for (name, value) in members {
        object.set(JsString::from_str(name), value);
    }
    object
}
