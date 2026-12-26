// Builds the starting workspaces with the frozen reference engine, and launches programs.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const FREEZE = new URL("./freeze.mjs", import.meta.url).href;
const FAKE = fileURLToPath(new URL("./provider-fake.mjs", import.meta.url));

/** Runs a script (with the preload) or a binary against one workspace. */
export function launch(program, args, { root, now, seq, env }) {
	const script = /\.[cm]?js$/.test(program);
	const command = script ? process.execPath : path.resolve(program);
	const full = script ? ["--import", FREEZE, program, ...args] : args;
	const settings = { HOUSING_OPS_ROOT: root, HOUSING_OPS_FROZEN_NOW: now };
	settings.HOUSING_OPS_FREEZE_SEQ = String(seq);
	const run = spawnSync(command, full, {
		env: { ...process.env, ...env, ...settings },
		stdio: ["ignore", "pipe", "pipe"],
		timeout: 30_000,
	});
	if (run.error) throw run.error;
	const { status: exit, stdout, stderr } = run;
	return { exit, stdout, stderr: stderr.toString("utf8") };
}

const instance = { version: 1, name: "Home", country: "ie", market: "rent" };
const profile = {
	...{ market: "rent", country: "ie", minSizeM2: 30 },
	budget: { max: 2600, currency: "EUR", min: 900 },
	areas: ["Portobello", "Stoneybatter", "Laoghaire"],
	bedrooms: { min: 1, max: 3 },
};
const shared = (pipeline, providers) => ({
	pipeline: { version: 1, ...pipeline },
	providers: { version: 1, providers },
	publishers: { version: 1 },
});
const provider = (name, more) => ({
	...{ id: `fake-${name}`, type: "process", country: "ie" },
	...{ markets: ["rent"], command: process.execPath, args: [FAKE, name] },
	...more,
});
const stages = "budget bedrooms location type size unknown".split(" ");
const config = shared(
	{ filters: stages.map((id) => ({ id })), zz_free: { b: 1, 2: 1 } },
	[provider("a"), provider("b", { enabled: false, env: { ZZ: "1" } })],
);

// Valid documents that no schema has put in order, with members it does not know.
const oddProfile = `{"zz_custom": {"b": 1, "2": []}, "7": "seven", "country": "ie",
	"budget": {"currency": "EUR", "zz": 1, "max": 2.6e3}, "market": "rent", "areas": [],
	"bedrooms": {"max": 3.0}, "layouts": ["studio"], "notes": "caf\\u00e9 \\ud83c"}`;
const oddConfig = `{"zz": 1, "publishers": {"version": 1.0}, "providers": {"zz": [], "version": 1,
	"providers": [{"env": {"Z": "1", "10": "x", "2": "y"}, "command": "node", "zz": 1,
	"markets": ["buy", "rent"], "country": "ie", "type": "process", "id": "odd"}]},
	"pipeline": {"filters": [{"missing": "fail", "id": "size", "zz": 1},
	{"id": "budget", "enabled": false}], "version": 1}}`;
const oneTooMany = `UPDATE config SET document =
	json_set(document, '$.providers.providers[0].timeoutMs', 9007199254740992)`;
// More distinct values than the digest lists.
const likeAll = `INSERT INTO interactions (id, member_id, offer_id, action, created_at)
	SELECT 'liked-' || id, 'local', id, 'favorited', fetched_at FROM offers`;

function sql(root, statement, ...values) {
	const database = new Database(path.join(root, "data", "housing.db"));
	try {
		const query = database.prepare(statement);
		return query.reader ? query.pluck().all() : query.run(...values);
	} finally {
		database.close();
	}
}

/** Reactions and judgments spread over the queued offers. */
function judgments(offers) {
	const liked = [1200, 2000, 2100.5, 2400].map(
		(amount) => offers.find((offer) => offer.price.amount === amount).id,
	);
	// Sorted by fetch time, so that offers tied on it land in the same view.
	const ids = offers
		.toSorted((x, y) => x.fetchedAt.localeCompare(y.fetchedAt))
		.map((offer) => offer.id)
		.filter((id) => !liked.includes(id));
	const judge = (tier, value, more = "") =>
		ids
			.splice(0, 2)
			.map(
				(id) =>
					`verdict set ${id} --tier ${tier} --verdict ${value} --reason fits${more}`,
			);
	const react = (id, action) => `interact ${id} --action ${action}`;
	const extras =
		" --pros light,quiet --cons stairs --price-assessment fair --red-flags damp --recommendation visit --confidence 0.75";
	const reasons = ["zeta", "alfa", "Beta", "è"];
	return [
		...judge("triage", "screened"),
		...judge("analyse", "shortlist", extras),
		...judge("triage", "reject"),
		...judge("analyse", "hold"),
		...reasons.map((r, i) => `${react(ids[i], "rejected")} --reason ${r}`),
		...liked.map((id) => react(id, "favorited")),
		react(ids[4], "viewed"),
		react(ids[5], "viewed"),
		react(ids[5], "shared"),
		react(liked[0], "visited"),
		react(liked[0], "favorited"),
		'profile set zz_custom "last"',
		'profile set 7 "seven"',
	].map((line) => line.split(" "));
}

export function buildFixtures(tsMain, dir) {
	fs.rmSync(dir, { recursive: true, force: true });
	const at = (...parts) => path.join(dir, ...parts);
	const copy = (from, to) => fs.cpSync(at(from), at(to), { recursive: true });
	const json = (name, value) => {
		fs.writeFileSync(at(name), JSON.stringify(value));
		return at(name);
	};
	let seq = 0;
	const run = (name, args, hour = seq, env = {}) => {
		const now = new Date(Date.UTC(2026, 0, 1, hour)).toISOString();
		const options = { root: at(name), now, seq: ++seq, env };
		const { stdout } = launch(tsMain, args, options);
		const envelope = JSON.parse(stdout);
		if (!envelope.ok) throw new Error(`${args.join(" ")}: ${stdout}`);
		return envelope.data;
	};

	for (const name of ["empty", "fresh"])
		fs.mkdirSync(at(name), { recursive: true });
	const input = { instance, profile, config: shared({}, []) };
	run("fresh", ["init", "--file", json("init.json", input)]);
	copy("fresh", "full");
	run("full", ["config", "set", json("config.json", config)]);
	// One scan per provider at the same instant: that is what makes arrival ties.
	for (const round of [1, 2])
		for (const id of ["fake-a", "fake-b"])
			run("full", ["scan", "--provider", id], round * 500, {
				HOUSING_OPS_FAKE_ROUND: String(round),
			});
	const { offers } = run("full", ["queue", "--limit", "100"]);
	for (const args of judgments(offers)) run("full", args);
	const offerIds = sql(at("full"), "SELECT id FROM offers ORDER BY rowid");

	const derived = ["http-only", "broken-instance", "schema3"];
	derived.push("corrupt-config", "corrupt-offer", "odd", "unsafe-integer");
	for (const name of derived) copy("full", name);
	const text = fs.readFileSync(at("full", "instance.yml"), "utf8");
	const http = text.replace("- cli", "- http");
	fs.writeFileSync(at("http-only", "instance.yml"), http);
	fs.writeFileSync(at("broken-instance", "instance.yml"), "version: [\n");
	sql(at("schema3"), "INSERT INTO _migrations VALUES (3, 'later')");
	sql(at("corrupt-config"), "UPDATE config SET document = '{broken'");
	sql(at("odd"), "UPDATE member_profiles SET profile = ?", oddProfile);
	sql(at("odd"), "UPDATE config SET document = ?", oddConfig);
	sql(at("odd"), likeAll);
	sql(at("unsafe-integer"), oneTooMany);
	const corrupt = "UPDATE offers SET price = '{broken' WHERE id = ?";
	sql(at("corrupt-offer"), corrupt, offerIds[0]);
	// Copied while the writer is open: what a killed one leaves, rows only in the WAL.
	copy("full", "writer");
	const writer = new Database(at("writer", "data", "housing.db"));
	writer.pragma("wal_autocheckpoint = 0");
	writer.exec("UPDATE offers SET description = 'only in the WAL'");
	const filter = (name) => !name.endsWith("-shm");
	fs.cpSync(at("writer"), at("killed"), { recursive: true, filter });
	writer.close();
	copy("fresh", "schema0");
	fs.rmSync(at("schema0", "data"), { recursive: true });
	fs.mkdirSync(at("schema0", "data"));
	sql(at("schema0"), "CREATE TABLE unrelated (x)");
	return { dir, info: { offerIds, corruptId: offerIds[0] } };
}
