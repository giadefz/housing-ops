use std::fmt;

use super::{JsObject, JsString, JsValue};

/// `stringify` and drop recurse, so deeper documents are refused, unlike in Node.
const MAX_DEPTH: usize = 512;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct JsonError {
    pub offset: usize,
    pub message: &'static str,
}

impl fmt::Display for JsonError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{} at byte {}", self.message, self.offset)
    }
}

impl std::error::Error for JsonError {}

/// Accepts and rejects what `JSON.parse` does, up to `MAX_DEPTH` levels.
pub fn parse(text: &str) -> Result<JsValue, JsonError> {
    let mut reader = Reader { text, pos: 0 };
    let value = reader.value()?;
    reader.skip_space();
    if reader.pos < text.len() {
        return Err(reader.error("text after the value"));
    }
    Ok(value)
}

/// A container still being read; an object also holds the name awaiting its value.
enum Open {
    Arr(Vec<JsValue>),
    Obj(JsObject, JsString),
}

struct Reader<'a> {
    text: &'a str,
    pos: usize,
}

impl Reader<'_> {
    fn error(&self, message: &'static str) -> JsonError {
        JsonError {
            offset: self.pos,
            message,
        }
    }

    fn peek(&self) -> Option<u8> {
        self.text.as_bytes().get(self.pos).copied()
    }

    fn eat(&mut self, byte: u8) -> bool {
        let found = self.peek() == Some(byte);
        self.pos += usize::from(found);
        found
    }

    fn skip_space(&mut self) {
        while matches!(self.peek(), Some(b' ' | b'\t' | b'\n' | b'\r')) {
            self.pos += 1;
        }
    }

    /// Reads one value, keeping the open containers in a list instead of recursing.
    fn value(&mut self) -> Result<JsValue, JsonError> {
        let mut open: Vec<Open> = Vec::new();
        loop {
            self.skip_space();
            let mut value = match self.peek() {
                Some(b'[' | b'{') if open.len() == MAX_DEPTH => {
                    return Err(self.error("nesting too deep"));
                }
                Some(b'[') => {
                    self.pos += 1;
                    self.skip_space();
                    if !self.eat(b']') {
                        open.push(Open::Arr(Vec::new()));
                        continue;
                    }
                    JsValue::Arr(Vec::new())
                }
                Some(b'{') => {
                    self.pos += 1;
                    self.skip_space();
                    if !self.eat(b'}') {
                        open.push(Open::Obj(JsObject::new(), self.key()?));
                        continue;
                    }
                    JsValue::Obj(JsObject::new())
                }
                Some(b'"') => JsValue::Str(self.string()?),
                Some(b'-' | b'0'..=b'9') => self.number()?,
                _ => self.keyword()?,
            };
            // Store the value, then close every container that ends right after it.
            loop {
                let Some(mut container) = open.pop() else {
                    return Ok(value);
                };
                let close = match &mut container {
                    Open::Arr(items) => {
                        items.push(value);
                        b']'
                    }
                    Open::Obj(object, key) => {
                        object.set(std::mem::take(key), value);
                        b'}'
                    }
                };
                self.skip_space();
                if self.eat(b',') {
                    if let Open::Obj(_, key) = &mut container {
                        *key = self.key()?;
                    }
                    open.push(container);
                    break;
                }
                if !self.eat(close) {
                    return Err(self.error("expected ',' or a closing bracket"));
                }
                value = match container {
                    Open::Arr(items) => JsValue::Arr(items),
                    Open::Obj(object, _) => JsValue::Obj(object),
                };
            }
        }
    }

    /// A property name and its colon.
    fn key(&mut self) -> Result<JsString, JsonError> {
        self.skip_space();
        if self.peek() != Some(b'"') {
            return Err(self.error("expected a property name"));
        }
        let key = self.string()?;
        self.skip_space();
        if !self.eat(b':') {
            return Err(self.error("expected ':'"));
        }
        Ok(key)
    }

    fn keyword(&mut self) -> Result<JsValue, JsonError> {
        let words = [
            ("null", JsValue::Null),
            ("true", JsValue::Bool(true)),
            ("false", JsValue::Bool(false)),
        ];
        let rest = &self.text[self.pos..];
        let found = words.into_iter().find(|(word, _)| rest.starts_with(word));
        let (word, value) = found.ok_or_else(|| self.error("expected a value"))?;
        self.pos += word.len();
        Ok(value)
    }

    fn number(&mut self) -> Result<JsValue, JsonError> {
        let start = self.pos;
        self.eat(b'-');
        if !self.eat(b'0') {
            self.digits()?;
        }
        if self.eat(b'.') {
            self.digits()?;
        }
        if self.eat(b'e') || self.eat(b'E') {
            let _sign = self.eat(b'+') || self.eat(b'-');
            self.digits()?;
        }
        // Too large becomes infinity and `-0` keeps its sign, as in JavaScript.
        let number = self.text[start..self.pos].parse();
        number
            .map(JsValue::Num)
            .map_err(|_| self.error("bad number"))
    }

    fn digits(&mut self) -> Result<(), JsonError> {
        let start = self.pos;
        while self.peek().is_some_and(|b| b.is_ascii_digit()) {
            self.pos += 1;
        }
        let found = (self.pos > start).then_some(());
        found.ok_or_else(|| self.error("expected a digit"))
    }

    fn string(&mut self) -> Result<JsString, JsonError> {
        self.pos += 1;
        let mut out = JsString::default();
        loop {
            let start = self.pos;
            while matches!(self.peek(), Some(b) if b >= 0x20 && b != b'"' && b != b'\\') {
                self.pos += 1;
            }
            out.0
                .extend_from_slice(&self.text.as_bytes()[start..self.pos]);
            if self.eat(b'"') {
                return Ok(out);
            }
            if !self.eat(b'\\') {
                return Err(self.error("unterminated string or raw control character"));
            }
            out.push_unit(self.escape()?);
        }
    }

    /// The code unit named after a backslash.
    fn escape(&mut self) -> Result<u16, JsonError> {
        let letter = self.peek();
        self.pos += 1;
        Ok(match letter {
            Some(b @ (b'"' | b'\\' | b'/')) => u16::from(b),
            Some(b'b') => 0x08,
            Some(b'f') => 0x0C,
            Some(b'n') => 0x0A,
            Some(b'r') => 0x0D,
            Some(b't') => 0x09,
            Some(b'u') => {
                let unit = self
                    .text
                    .get(self.pos..self.pos + 4)
                    .filter(|hex| hex.bytes().all(|b| b.is_ascii_hexdigit()))
                    .and_then(|hex| u16::from_str_radix(hex, 16).ok())
                    .ok_or_else(|| self.error("bad \\u escape"))?;
                self.pos += 4;
                unit
            }
            _ => return Err(self.error("bad escape")),
        })
    }
}
