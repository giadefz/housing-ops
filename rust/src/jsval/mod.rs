//! JavaScript values that behave like the ones in the TypeScript engine: property
//! order, UTF-16 strings, `JSON.parse`, `JSON.stringify` and number text.

mod number;
mod parse;
mod stringify;

use std::collections::{BTreeMap, HashMap};

pub use number::{js_round, number_from_str, number_to_string};
pub use parse::{JsonError, parse};
pub use stringify::stringify;

/// A JavaScript string kept as WTF-8: UTF-8 that may also hold unpaired surrogates.
#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct JsString(Vec<u8>);

impl JsString {
    #[allow(clippy::should_implement_trait)] // cannot fail, unlike `FromStr`
    pub fn from_str(text: &str) -> Self {
        Self(text.as_bytes().to_vec())
    }

    /// `None` when the string holds an unpaired surrogate.
    pub fn as_str(&self) -> Option<&str> {
        std::str::from_utf8(&self.0).ok()
    }

    /// One U+FFFD for each unpaired surrogate, as Node writes it to SQLite.
    pub fn to_lossy(&self) -> String {
        let mut out = String::new();
        for (run, surrogate) in self.runs() {
            out.push_str(run);
            out.extend(surrogate.map(|_| char::REPLACEMENT_CHARACTER));
        }
        out
    }

    /// Well-formed runs, each with the unpaired surrogate that ends it, if any.
    fn runs(&self) -> impl Iterator<Item = (&str, Option<u16>)> {
        let mut rest = self.0.as_slice();
        std::iter::from_fn(move || {
            let run = rest.utf8_chunks().next()?.valid();
            // Only this module builds the bytes: what ends a run is a 3-byte surrogate.
            let surrogate = rest[run.len()..].first_chunk::<3>();
            rest = &rest[(run.len() + 3).min(rest.len())..];
            let unit =
                |&[_, b, c]: &[u8; 3]| 0xD000 | u16::from(b & 0x3F) << 6 | u16::from(c & 0x3F);
            Some((run, surrogate.map(unit)))
        })
    }

    /// Appends a UTF-16 code unit, joining it to a high surrogate right before it.
    fn push_unit(&mut self, unit: u16) {
        let mut code = u32::from(unit);
        if let [.., 0xED, second @ 0xA0..=0xAF, third] = self.0[..]
            && (0xDC00..=0xDFFF).contains(&unit)
        {
            let high = u32::from(second & 0x0F) << 6 | u32::from(third & 0x3F);
            code = 0x10000 + (high << 10) + u32::from(unit - 0xDC00);
            self.0.truncate(self.0.len() - 3);
        }
        let byte = |shift: u32| 0x80 | (code >> shift & 0x3F) as u8;
        match char::from_u32(code) {
            Some(c) => self
                .0
                .extend_from_slice(c.encode_utf8(&mut [0; 4]).as_bytes()),
            None => self.0.extend([0xED, byte(6), byte(0)]),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum JsValue {
    Null,
    Bool(bool),
    Num(f64),
    Str(JsString),
    Arr(Vec<JsValue>),
    Obj(JsObject),
}

/// Where a property sits: array indexes first, then the rest by arrival.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
enum Slot {
    Index(u32),
    Named(u64),
}

/// An object that lists its properties in JavaScript order.
#[derive(Clone, Debug, Default)]
pub struct JsObject {
    slots: HashMap<Vec<u8>, Slot>,
    entries: BTreeMap<Slot, (JsString, JsValue)>,
    arrivals: u64,
}

impl JsObject {
    pub fn new() -> Self {
        Self::default()
    }

    /// A key already there keeps its place and takes the new value.
    pub fn set(&mut self, key: JsString, value: JsValue) {
        self.arrivals += 1;
        let fresh = array_index(&key).map_or(Slot::Named(self.arrivals), Slot::Index);
        let slot = *self.slots.entry(key.0.clone()).or_insert(fresh);
        self.entries.insert(slot, (key, value));
    }

    pub fn get(&self, key: &str) -> Option<&JsValue> {
        let slot = self.slots.get(key.as_bytes())?;
        self.entries.get(slot).map(|(_, value)| value)
    }

    pub fn remove(&mut self, key: &str) -> Option<JsValue> {
        let slot = self.slots.remove(key.as_bytes())?;
        self.entries.remove(&slot).map(|(_, value)| value)
    }

    pub fn iter(&self) -> impl Iterator<Item = (&JsString, &JsValue)> {
        self.entries.values().map(|(key, value)| (key, value))
    }
}

impl PartialEq for JsObject {
    fn eq(&self, other: &Self) -> bool {
        self.entries.values().eq(other.entries.values())
    }
}

/// The canonical text of an integer from 0 to 4294967294.
fn array_index(key: &JsString) -> Option<u32> {
    let text = key.as_str()?;
    let index: u32 = text.parse().ok()?;
    (index != u32::MAX && index.to_string() == text).then_some(index)
}
