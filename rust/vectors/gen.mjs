// Vectors from Node itself, the same on every run: node rust/vectors/gen.mjs
import { writeFileSync } from "node:fs";

let seed = 0x1d872b41;
function random() {
	seed = (seed + 0x6d2b79f5) | 0;
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (n) => Math.floor(random() * n);
const pick = (list) => list[int(list.length)];
const many = (max, item) => Array.from({ length: int(max) }, item);

const hex = (text) => Buffer.from(text, "utf8").toString("hex");
const view = new DataView(new ArrayBuffer(8));
function bits(n) {
	// One NaN pattern, so the files do not depend on how V8 stores NaN.
	view.setFloat64(0, n);
	if (Number.isNaN(n)) return "7ff8000000000000";
	return view.getBigUint64(0).toString(16).padStart(16, "0");
}
function anyDouble() {
	view.setUint32(0, int(2 ** 32));
	view.setUint32(4, int(2 ** 32));
	return view.getFloat64(0);
}
function save(name, values, row) {
	const text = values.map((value) => row(value).join("\t") + "\n").join("");
	writeFileSync(new URL(name, import.meta.url), text);
}
const words = (text) => text.split(" ");

const numbers = [0, -0, 1, -1, 48, 1500, 0.1, 0.1 + 0.2, 1 / 3, 1e20, 1e21];
numbers.push(1e-6, 1e-7, 2 ** 53 - 1, 2 ** 53, 2 ** 53 + 2, 5e-324, 2 ** -1022);
numbers.push(Number.MAX_VALUE, NaN, Infinity, -Infinity, 2.5, -2.5, -2.6);
numbers.push(-0.5, -0.4, 0.49999999999999994, 4503599627370495.5);
for (let e = -30; e <= 30; e++)
	numbers.push(10 ** e, -1.5 * 10 ** e, 2 ** (3 * e));
const kinds = [
	anyDouble,
	() => int(10000) - 100,
	() => int(1000000) / 100,
	() => int(20) - 10 + pick([0, 0.25, 0.5, 0.75]),
	() => (random() - 0.5) * 10 ** (int(50) - 25),
	() => int(1000) * 10 ** pick([-10, -9, -8, -7, 18, 19, 20, 21]),
];
while (numbers.length < 3100) numbers.push(pick(kinds)());
save("numbers.tsv", numbers, (n) => [bits(n), hex(String(n))]);
const rounded = numbers.filter((_, i) => i < 30 || i % 10 === 0);
save("round.tsv", rounded, (n) => [bits(n), bits(Math.round(n))]);

const strings = words(
	"0x10 0X1F 0b11 0B101 0o17 0O7 0x 0b2 0o8 -0x10 +0x10 5. .5 +5 -5 -0 1e2 1E+2 1e-2 1e e5 . + - Infinity +Infinity -Infinity infinity inf -inf nan NaN 5_0 1,5 00012 010 1e999 -1e999 1e-999 1e99999999999999999999 1.2.3 ++1 --1 5px 0x1.8 1n 0x20000000000001 0x20000000000003 0xffffffffffffffff",
);
strings.push("", "1 2", "\u0000 1", "\u00855", "\u180e5", "\u200b5");
strings.push("0x" + "f".repeat(260), "0b1" + "0".repeat(52) + "1");
const spaces =
	"\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff";
for (const space of spaces) strings.push(`${space}12${space}`, space);
for (let i = 0; i < 40; i++)
	strings.push("0x" + many(20, () => "0123456789abcdefF"[int(17)]).join(""));
const pieces = words("0 1 5 9 . e + - x b o a _ Infinity 0x");
pieces.push(" ", "\t", "\u0085");
while (strings.length < 260) strings.push(many(7, () => pick(pieces)).join(""));
save("strings.tsv", strings, (s) => [hex(s), bits(Number(s))]);

// JSON documents are built as source text, to get odd spellings and duplicate keys.
const chars = [...'ab01 "\\/\b\f\n\r\t\u0000\u001f\u007f\u2028\u2029\ufeffé€'];
chars.push("😀", "\ud83d", "\ude00");
const keys = words("a b z 0 1 2 10 01 -1 1.5 4294967294 4294967295 __proto__");
keys.push("", "é", "\ud83d", "constructor");
const literals = words(
	"null true false 0 -0 1 -7 48 1500.0 1e21 1E-7 1e+2 9007199254740993 1e999 -1e999 123.456",
);
const space = () => pick(["", "", "", " ", "\n", "\t", "\r", "  "]);
function unit(c) {
	const code = c.charCodeAt(0).toString(16).padStart(4, "0");
	return "\\u" + (random() < 0.5 ? code : code.toUpperCase());
}
function quoted(s) {
	if (random() < 0.8) return JSON.stringify(s);
	return `"${s.split("").map(unit).join("")}"`;
}
const list = (item) => many(4, item).join(",") || space();
function source(depth) {
	const kind = int(depth > 2 ? 3 : 5);
	const member = () =>
		space() + quoted(pick(keys)) + space() + ":" + source(depth + 1);
	let body;
	if (kind === 0) body = pick(literals);
	else if (kind < 3) body = quoted(many(5, () => pick(chars)).join(""));
	else if (kind === 3) body = `[${list(() => source(depth + 1))}]`;
	else body = `{${list(member)}}`;
	return space() + body + space();
}
function row(input) {
	try {
		const value = JSON.parse(input);
		return [
			input,
			JSON.stringify(value, null, 2),
			JSON.stringify(value),
		].map(hex);
	} catch {
		return [hex(input), "ERR"];
	}
}

const documents = words(
	'{"b":1,"10":1,"2":1} {"a":1,"b":2,"a":3} {"__proto__":{"a":1}} 1500.0 [] {} [[],{}] "\\ud83d" "\\ud83d\\ude00" "\\ude00\\ud83d" "\\ud83d\\ud83d\\ude00" "\\/" "\u007f\u2028\u2029" 01 -01 1. +1 .5 1e 1e+ - 0x1 NaN Infinity -Infinity undefined nul truex \'a\' [1,] [,1] {a:1} {1:2} {}{} [1]] [[1]',
);
documents.push("", " ", "\ufeff{}", "- 1", "1 2", '{"a":1,}', '{"a" 1}');
documents.push('{"a":}', '"abc', '"a\\x"', '"\\u12"', '"\\u12g4"', '"\\u+123"');
documents.push('"\\U0041"', '"\t"', '"\n"', '"\u0000"', '"\u001f"', '"\\');
documents.push("\u00a01", "\v1", "\f1", "\u20281", "1/*c*/", "[".repeat(1000));
while (documents.length < 320) documents.push(source(0));
const noise = [...'{}[]",:\\019.eE+- \t\n\u0001tfnu\ufeff'];
for (let i = 0; i < 160; i++) {
	// Whole code points, so that no raw half of a pair reaches the input.
	const broken = Array.from(pick(documents.slice(-260)));
	const extra = random() < 0.7 ? [pick(noise)] : [];
	broken.splice(int(broken.length + 1), int(2), ...extra);
	documents.push(broken.join(""));
}
save("json.tsv", documents, row);
