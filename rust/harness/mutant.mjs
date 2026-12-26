// A rigged "program B": runs the reference engine and spoils exactly one thing.
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { launch } from "./fixture.mjs";

const { env, argv } = process;
// The clock and ids settings are inherited from the caller.
const run = launch(env.HOUSING_OPS_TS_MAIN, argv.slice(2), {
	root: env.HOUSING_OPS_ROOT,
	now: env.HOUSING_OPS_FROZEN_NOW,
	seq: env.HOUSING_OPS_FREEZE_SEQ,
});
// latin1 keeps every byte as it is.
let out = run.stdout.toString("latin1");
let err = run.stderr;
let exit = run.exit;
const swap = (from, to) => (out = out.replace(from, to));

const mutations = {
	"key-order": () => swap(/("ok": \w+,)\n {2}("version": 2,)/, "$2\n  $1"),
	"number-format": () => swap(/: 2000(?=[,\n])/, ": 2000.0"),
	"row-order": () => {
		const envelope = JSON.parse(run.stdout);
		const offers = envelope.data?.offers;
		if (!(offers?.length > 1)) return;
		[offers[0], offers[1]] = [offers[1], offers[0]];
		const text = `${JSON.stringify(envelope, null, 2)}\n`;
		out = Buffer.from(text).toString("latin1");
	},
	"exit-code": () => exit++,
	"error-code": () => swap(/("code": "\w+)"/, '$1_X"'),
	"extra-stdout-line": () => (out += "\n"),
	"warning-dropped": () =>
		(err = err.replace(/^housing-ops: warning: .*\n/m, "")),
	"db-write": () => {
		const file = path.join(env.HOUSING_OPS_ROOT, "data", "housing.db");
		if (!fs.existsSync(file)) return;
		const touch = "UPDATE _migrations SET applied_at = applied_at || ' '";
		new Database(file).exec(touch).close();
	},
	// Nothing to spoil: the engine itself moves the WAL into the database.
	"wal-moved": () => {},
};

mutations[env.HOUSING_OPS_MUTANT]();
process.stdout.write(out, "latin1");
process.stderr.write(err);
process.exitCode = exit;
