/// ECMAScript `Number::toString`, `NaN` and `Infinity` included.
pub fn number_to_string(n: f64) -> String {
    ryu_js::Buffer::new().format(n).to_owned()
}

/// ECMAScript `Number(string)`.
pub fn number_from_str(s: &str) -> f64 {
    let text = s.trim_matches(is_js_space);
    if text.is_empty() {
        return 0.0;
    }
    for (lower, upper, width) in [("0x", "0X", 4), ("0o", "0O", 3), ("0b", "0B", 1)] {
        if let Some(digits) = text
            .strip_prefix(lower)
            .or_else(|| text.strip_prefix(upper))
        {
            return power_of_two_radix(digits, width);
        }
    }
    match text {
        "Infinity" | "+Infinity" => f64::INFINITY,
        "-Infinity" => f64::NEG_INFINITY,
        // With only these characters Rust and JavaScript read the same decimals.
        _ if text.bytes().all(|b| b"0123456789.eE+-".contains(&b)) => {
            text.parse().unwrap_or(f64::NAN)
        }
        _ => f64::NAN,
    }
}

/// `Math.round`: halves go up, and the sign stays even on zero.
pub fn js_round(x: f64) -> f64 {
    let floor = x.floor();
    let rounded = if x - floor >= 0.5 { floor + 1.0 } else { floor };
    rounded.copysign(x)
}

/// JavaScript counts U+FEFF as a space and U+0085 as not one; Rust does the opposite.
fn is_js_space(c: char) -> bool {
    (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}'
}

/// Hex, octal or binary digits of any length, rounded once to the nearest double.
fn power_of_two_radix(digits: &str, width: u32) -> f64 {
    // `head` keeps the first 63 bits; `sticky` remembers any one dropped after them.
    let (mut head, mut dropped, mut sticky) = (0u64, 0i32, 0u64);
    for c in digits.chars() {
        let Some(digit) = c.to_digit(1 << width) else {
            return f64::NAN;
        };
        for shift in (0..width).rev() {
            let bit = u64::from(digit >> shift & 1);
            if head >> 62 == 0 {
                head = head << 1 | bit;
            } else {
                dropped = dropped.saturating_add(1);
                sticky |= bit;
            }
        }
    }
    if digits.is_empty() {
        return f64::NAN;
    }
    (head | sticky) as f64 * 2f64.powi(dropped)
}
