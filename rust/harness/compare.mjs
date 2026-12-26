// Runs two programs with one command line on one copied workspace and compares everything.
// compare.mjs --ts-main <f> --b <program|ts> --scenario <name> --work <dir> [--identical]
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { snapshot } from "./dump.mjs";
import { buildFixtures, launch } from "./fixture.mjs";

const NOW = "2026-03-01T12:00:00.000Z";
const warnings = ({ stderr }) =>
	stderr.match(/^housing-ops: warning:.*$/gm)?.join("\n") ?? "";

function around(left, right) {
	let at = 0;
	while (at < left.length && left[at] === right[at]) at++;
	const cut = (text) =>
		JSON.stringify(text.slice(Math.max(0, at - 40), at + 40));
	return `at ${at}: A ${cut(left)} B ${cut(right)}`;
}

/** One envelope printed as the engine prints it, minus the error wording. */
function shape(stdout, dropHint = false) {
	const text = stdout.toString("utf8");
	try {
		const envelope = JSON.parse(text);
		if (text === `${JSON.stringify(envelope, null, 2)}\n`) {
			if (envelope.error?.message) envelope.error.message = "*";
			if (dropHint) delete envelope.error?.hint;
			return JSON.stringify(envelope);
		}
	} catch {
		// Not JSON: compared as raw text below.
	}
	return `not one envelope: ${text}`;
}

/** The exit code and stdout, as each mode wants them compared: [channel, A, B]. */
function outputs(mode, expect, a, b) {
	const latin1 = (bytes) => bytes.toString("latin1");
	const read = mode === "code" ? shape : latin1;
	if (mode !== "declared")
		return [
			["exit", a.exit, b.exit],
			["stdout", read(a.stdout), read(b.stdout)],
		];
	const error = { code: expect.code, message: "*" };
	const wanted = JSON.stringify({ ok: false, version: 2, error });
	const got = expect.stdout ? latin1(b.stdout) : shape(b.stdout, true);
	// A difference that is gone has to leave the list.
	const answers = [a, b].map(
		(run) => `${run.exit} ${shape(run.stdout, true)}`,
	);
	const gone = answers[0] === answers[1];
	return [
		["exit", expect.exit, b.exit],
		["stdout", expect.stdout ?? wanted, got],
		["reference", "another answer", gone ? "the same" : "another answer"],
	];
}

const sum = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** The bytes of the database. A reader may leave an empty WAL: that counts as none. */
function files(root) {
	const names = ["housing.db", "housing.db-wal"];
	const lines = names.map((name) => {
		const file = path.join(root, "data", name);
		const bytes = fs.existsSync(file) ? fs.readFileSync(file) : "";
		return `${name}: ${bytes.length} bytes, ${sum(bytes)}`;
	});
	return lines.join("\n");
}

export async function runScenario(options) {
	const { tsMain, b, scenario, work, identical, fixtures } = options;
	const { default: steps } = await import(`./scenarios/${scenario}.mjs`);
	const root = path.resolve(work, "root");
	const failures = [];
	let total = 0;
	for (const [seq, [fixture, line, extra]] of steps(
		fixtures.info,
	).entries()) {
		const step = { mode: "bytes", name: `${fixture}: ${line}`, ...extra };
		const restore = () => {
			fs.rmSync(root, { recursive: true, force: true, maxRetries: 10 });
			const source = path.join(fixtures.dir, fixture);
			fs.cpSync(source, root, { recursive: true });
			const yml = path.join(root, "instance.yml");
			if (step.instance) fs.writeFileSync(yml, step.instance);
		};
		const args = line.split(" ").filter(Boolean);
		const env = { ...options.env, HOUSING_OPS_TS_MAIN: tsMain };
		const settings = { root, now: NOW, seq, env };

		restore();
		const start = snapshot(root);
		const a = launch(tsMain, args, settings);
		// The reference may migrate, so TS against TS compares the two results.
		let want = identical ? snapshot(root) : start;
		restore();
		const before = files(root);
		const other = launch(b, args, settings);
		const after = files(root);
		let got = snapshot(root);
		// A member created by a migration is stamped by SQLite's own clock.
		if (identical && !start.includes("CREATE TABLE members")) {
			const clock = /^(members .*created_at=)text:"[^"]*"/gm;
			want = want.replace(clock, "$1clock");
			got = got.replace(clock, "$1clock");
		}

		const mode = identical ? "bytes" : step.mode;
		const pairs = outputs(mode, step.expect, a, other);
		if (step.warnings)
			pairs.push(["warnings", warnings(a), warnings(other)]);
		pairs.push(["database", want, got]);
		// The engine moves the WAL into the database when it closes; a reader must not.
		if (!identical) pairs.push(["files", before, after]);
		const different = pairs.filter(([, left, right]) => left !== right);
		const name = `${scenario}/${step.name}`;
		total++;
		if (different.length === 0) {
			if (!options.quiet) console.log(`PASS ${name}`);
			continue;
		}
		const channels = different.map(([channel]) => channel).join(",");
		failures.push({ name, channels });
		if (options.stopAtFirst) break;
		const [channel, left, right] = different[0];
		const detail = around(String(left), String(right));
		console.log(`FAIL ${name}: ${channel} ${detail}`);
	}
	return { total, failures };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
	const names = ["ts-main", "b", "scenario", "work"];
	const flags = names.map((name) => [name, { type: "string" }]);
	const options = Object.fromEntries(flags);
	options.identical = { type: "boolean" };
	const { values } = parseArgs({ options });
	const tsMain = path.resolve(values["ts-main"]);
	const work = path.resolve(values.work);
	const b = values.b === "ts" ? tsMain : path.resolve(values.b);
	const fixtures = buildFixtures(tsMain, path.join(work, "fixtures"));
	const run = { ...values, tsMain, work, b, fixtures };
	const { failures } = await runScenario(run);
	process.exitCode = failures.length === 0 ? 0 : 1;
}
