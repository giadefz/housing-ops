// Exact text picture of a workspace: every file, and every database row with its types.
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

function cell(type, value) {
	if (type === "real") {
		const bits = Buffer.alloc(8);
		bits.writeDoubleBE(value);
		value = bits;
	}
	if (!Buffer.isBuffer(value)) return `${type}:${value}`;
	const text = value.toString("utf8");
	const exact = type === "text" && Buffer.from(text).equals(value);
	return `${type}:${exact ? JSON.stringify(text) : value.toString("hex")}`;
}

function rows(database, table) {
	const info = database.prepare("SELECT name FROM pragma_table_info(?)");
	const columns = info.pluck().all(table);
	// Text is read as bytes, so invalid UTF-8 cannot hide behind decoding.
	const select = columns.map(
		(c) =>
			`typeof("${c}"), CASE typeof("${c}") WHEN 'text' THEN CAST("${c}" AS BLOB) ELSE "${c}" END`,
	);
	const sql = `SELECT ${select} FROM "${table}" ORDER BY rowid`;
	const all = database.prepare(sql).safeIntegers(true).raw().all();
	const pair = (row) => (c, i) => `${c}=${cell(row[2 * i], row[2 * i + 1])}`;
	return all.map((row) => `${table} ${columns.map(pair(row)).join(" ")}`);
}

function dump(file) {
	const database = new Database(file, { readonly: true });
	try {
		const master = "SELECT * FROM sqlite_master ORDER BY rowid";
		const schema = database.prepare(master).all();
		const lines = schema.map((entry) => JSON.stringify(entry));
		for (const { type, name } of schema)
			if (type === "table") lines.push(...rows(database, name));
		return lines.join("\n");
	} finally {
		database.close();
	}
}

export function snapshot(root) {
	const describe = (name) => {
		const file = path.join(root, name);
		if (fs.statSync(file).isDirectory()) return `dir ${name}`;
		if (name.endsWith(".db")) return `db ${name}\n${dump(file)}`;
		return `file ${name} ${fs.readFileSync(file).toString("hex")}`;
	};
	const names = fs.readdirSync(root, { recursive: true }).sort();
	const kept = names.filter((name) => !/-(wal|shm)$/.test(name));
	return kept.map(describe).join("\n");
}
