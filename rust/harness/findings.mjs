// node rust/harness/findings.mjs --ts-main <main.js> --work <dir>
// Reproduces the behaviours listed in FINDINGS.md from the command line, with invented homes.
// Each line says whether the engine under test still shows it.
import { spawn, spawnSync } from "node:child_process";
import {
	appendFileSync,
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

if (process.argv[2] === "provider") {
	// A provider whose file is missing fails, like a site that is down.
	process.stdout.write(readFileSync(process.argv[3], "utf8"));
	process.exit();
}
if (process.argv[2] === "publisher") {
	const { event } = JSON.parse(readFileSync(0, "utf8"));
	appendFileSync(process.argv[3], `${event}\n`);
	process.exit();
}

const { values } = parseArgs({
	options: { "ts-main": { type: "string" }, work: { type: "string" } },
});
const main = path.resolve(values["ts-main"]);
const work = path.join(path.resolve(values.work), "findings");
const Database = createRequire(main)("better-sqlite3");
const SELF = fileURLToPath(import.meta.url);

const rent = (amount) => ({ amount, currency: "EUR", period: "month" });
const home = (n, more = {}) => ({
	listing_id: `h${n}`,
	url: `https://example.com/${n}`,
	market: "rent",
	price: rent(1000 + n),
	address_text: `${n} Example Street`,
	bedrooms: 2,
	...more,
});

/** A new workspace: a budget filter, a process provider for each id, one publisher. */
function workspace(name, { ids = ["one"], budget = 3000, timeoutMs } = {}) {
	const root = path.join(work, name);
	mkdirSync(root, { recursive: true });
	const file = (id) => path.join(root, `${id}.jsonl`);
	const heard = path.join(root, "events.txt");
	const env = { ...process.env, HOUSING_OPS_ROOT: root };
	const run = (...args) => {
		const options = { env, encoding: "utf8", timeout: 60_000, input: "" };
		const { stdout } = spawnSync(
			process.execPath,
			[main, ...args],
			options,
		);
		return JSON.parse(stdout);
	};
	const provider = (id) => ({
		id,
		type: "process",
		country: "ie",
		markets: ["rent"],
		command: process.execPath,
		args: [SELF, "provider", file(id)],
		...(timeoutMs ? { timeoutMs } : {}),
	});
	const publisher = {
		id: "ear",
		type: "process",
		events: ["offer.updated"],
		command: process.execPath,
		args: [SELF, "publisher", heard],
	};
	const setup = {
		instance: { version: 1, name: "Test", country: "ie", market: "rent" },
		profile: {
			market: "rent",
			country: "ie",
			budget: { max: budget, currency: "EUR" },
		},
		config: {
			pipeline: { version: 1, filters: [{ id: "budget" }] },
			providers: { version: 1, providers: ids.map(provider) },
			publishers: { version: 1, publishers: [publisher] },
		},
	};
	writeFileSync(path.join(root, "setup.json"), JSON.stringify(setup));
	const made = run("init", "--file", path.join(root, "setup.json"));
	if (!made.ok) throw new Error(made.error.message);
	const all = (sql) => {
		const db = new Database(path.join(root, "data", "housing.db"), {
			readonly: true,
		});
		try {
			return db.prepare(sql).all();
		} finally {
			db.close();
		}
	};
	return {
		env,
		run,
		all,
		count: (table) => all(`SELECT COUNT(*) AS n FROM ${table}`)[0].n,
		updates: () =>
			existsSync(heard)
				? readFileSync(heard, "utf8").split("\n").length - 1
				: 0,
		down: (id) => rmSync(file(id), { force: true }),
		lists: (id, ...lines) =>
			writeFileSync(
				file(id),
				lines
					.map((l) => (typeof l === "string" ? l : JSON.stringify(l)))
					.join("\n"),
			),
	};
}

const say = (number, seen, facts) =>
	console.log(
		`${String(number).padStart(2)} ${seen ? "seen    " : "not seen"} ${facts}`,
	);

rmSync(work, { recursive: true, force: true });

{
	const w = workspace("down", { ids: ["one", "two"] });
	w.lists("one", home(1), home(2));
	w.down("two");
	const first = w.run("scan");
	w.lists("two", home(3));
	w.run("scan");
	const feed = w.count("feed");
	say(
		1,
		feed < 3,
		`${first.error?.code}, then ok: 3 offers stored, ${feed} in the feed`,
	);
	w.run("feed", "fill");
	w.lists("one", home(1), home(2), home(4));
	w.down("two");
	w.run("scan");
	w.lists("two", home(3));
	w.run("scan");
	const added = [w.run("feed", "fill"), w.run("feed", "fill")].map(
		(r) => r.data.added,
	);
	const [pool, kept] = [w.count("pool"), w.count("feed")];
	say(
		2,
		kept < pool,
		`${pool} in the pool, ${kept} in the feed, two fills added ${added.join(" and ")}`,
	);
}
{
	const w = workspace("infinity");
	const odd = JSON.stringify(home(1, { extra: { floor: 9 } }));
	w.lists("one", odd.replace('"floor":9', '"floor":1e999'), home(2));
	w.run("scan");
	const fill = w.run("feed", "fill");
	w.run("scan");
	const lost = w.count("dead_letter");
	const said = fill.ok ? "ok" : fill.error.message.split("\n")[0];
	say(3, !fill.ok, `feed fill: ${said}; next scan: ${lost} in dead_letter`);
}
{
	const w = workspace("wider", { budget: 1500 });
	w.lists("one", home(1, { price: rent(2000) }));
	w.run("scan");
	w.run("profile", "set", "budget.max", "3000");
	w.run("scan");
	w.run("feed", "fill");
	say(
		4,
		w.count("feed") === 0,
		`budget 1500 to 3000, a home at 2000: ${w.count("feed")} in the feed`,
	);
}
{
	const w = workspace("emoji");
	w.lists(
		"one",
		JSON.stringify(home(1, { description: "X" })).replace(
			'"X"',
			'"nice \\ud83d"',
		),
	);
	for (let i = 0; i < 3; i++) w.run("scan");
	say(
		5,
		w.count("offer_versions") > 1,
		`the same record scanned 3 times: ${w.count("offer_versions")} versions, ${w.updates()} offer.updated`,
	);
}
{
	const w = workspace("dearer");
	w.lists("one", home(1));
	w.run("scan");
	w.lists("one", home(1, { price: rent(9000) }));
	w.run("scan");
	say(
		6,
		w.count("feed") === 1 && w.updates() === 0,
		`from 1001 to 9000 with a budget of 3000: ${w.count("feed")} in the feed, ${w.updates()} offer.updated`,
	);
}
{
	let wrong = 0;
	let rounds = 0;
	while (wrong === 0 && rounds < 8) {
		const w = workspace(`together-${++rounds}`, { ids: ["one", "two"] });
		const many = Array.from({ length: 400 }, (_, i) => home(i + 1));
		for (const id of ["one", "two"]) w.lists(id, ...many);
		const scan = () =>
			new Promise((done) =>
				spawn(process.execPath, [main, "scan"], {
					env: w.env,
					stdio: "ignore",
				}).on("close", done),
			);
		await Promise.all([scan(), scan()]);
		wrong = w.count("dead_letter");
	}
	say(
		7,
		wrong > 0,
		`two scans at once: ${wrong} valid records in dead_letter (round ${rounds})`,
	);
}
{
	const w = workspace("timeout", { timeoutMs: 3_000_000_000 });
	w.lists("one", home(1));
	const scan = w.run("scan");
	say(
		8,
		!scan.ok,
		`timeoutMs 3000000000: ${scan.ok ? "ok" : scan.error.message}`,
	);
}
{
	const w = workspace("alphabet");
	w.lists(
		"one",
		home(1, { address_text: "Οδός Αθηνάς 5" }),
		home(2, { address_text: "Οδός Ερμού 5" }),
	);
	w.run("scan");
	const [{ address_key: key }] = w.all("SELECT address_key FROM dwellings");
	say(
		9,
		w.count("dwellings") === 1,
		`two Greek addresses: ${w.count("dwellings")} dwelling, key "${key}"`,
	);
}
{
	const w = workspace("constructor");
	const { stdout } = spawnSync(process.execPath, [main, "constructor"], {
		env: w.env,
		encoding: "utf8",
	});
	const documents = stdout.match(/^\{/gm).length;
	say(
		10,
		documents > 1,
		`housing-ops constructor: ${documents} JSON documents on stdout`,
	);
}
rmSync(work, { recursive: true, force: true });
