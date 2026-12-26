// The Rust reader next to a program that keeps the database open and writes to it.
// coexist.mjs --ts-main <f> --b <program> --work <dir> [--break 1|2|3|4|5]
// --break rigs one probe, which must then fail.
import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import threads from "node:worker_threads";
import Database from "better-sqlite3";
import { snapshot } from "./dump.mjs";
import { buildFixtures, launch } from "./fixture.mjs";

const NOW = "2026-03-01T12:00:00.000Z";
const READS = 200;
const database = (root, options) =>
	new Database(path.join(root, "data", "housing.db"), options);

/** Probe 1: a judgment takes the offer out of the queue. */
const judge = (offer) =>
	`INSERT INTO decisions VALUES ('local', '${offer}', 'rejected', 'none')
	ON CONFLICT DO UPDATE SET market_status = 'rejected'`;

/** Probe 2: a copy of one offer under a new id, and a reaction to it. */
const add = (offer) => `BEGIN;
	INSERT INTO offers SELECT 'wal-offer', dwelling_id, provider, 'wal', url, market, price,
		images, 'only in the WAL', posted_at, fetched_at FROM offers WHERE id = '${offer}';
	INSERT INTO interactions (id, member_id, offer_id, action, created_at)
		VALUES ('wal-reaction', 'local', 'wal-offer', 'viewed', '${NOW}');
	COMMIT`;

/** Probe 3: two rows, read by the first and by the last query of `offer get`. */
const stamp = (offer, n) => [
	`UPDATE offers SET description = 'gen ${n}' WHERE id = '${offer}'`,
	`UPDATE verdicts SET reason = 'gen ${n}' WHERE rowid =
		(SELECT MIN(rowid) FROM verdicts WHERE offer_id = '${offer}')`,
];

/** Commits generations until told to stop; `shared` is [stop, last generation]. */
function writer({ root, offer, split, shared }) {
	const db = database(root);
	// No fsync: as many commits as possible land while a read is running.
	db.pragma("synchronous = OFF");
	for (let n = 1; !Atomics.load(shared, 0); n++) {
		const rows = stamp(offer, n);
		const one = [`BEGIN IMMEDIATE; ${rows.join("; ")}; COMMIT`];
		for (const sql of split ? rows : one) db.exec(sql);
		Atomics.store(shared, 1, n);
		if (n === 1) threads.parentPort.postMessage("writing");
	}
	db.close();
}

/** Probe 5: keeps everybody else out for a while, as an engine does while it closes. */
function locker({ root, hold }) {
	const db = database(root);
	db.pragma("locking_mode = EXCLUSIVE");
	db.exec("BEGIN EXCLUSIVE; COMMIT");
	threads.parentPort.postMessage("locked");
	Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, hold);
	db.close();
}

async function main() {
	const names = ["ts-main", "b", "work", "break"];
	const flags = names.map((name) => [name, { type: "string" }]);
	const { values } = parseArgs({ options: Object.fromEntries(flags) });
	const tsMain = path.resolve(values["ts-main"]);
	const work = path.resolve(values.work);
	const fixtures = buildFixtures(tsMain, path.join(work, "coexist-fixtures"));
	const [judged] = fixtures.info.offerIds;
	const fresh = (name) => {
		const dir = path.join(work, name);
		fs.rmSync(dir, { recursive: true, force: true });
		fs.cpSync(path.join(fixtures.dir, "full"), dir, { recursive: true });
		return dir;
	};
	const root = fresh("coexist-root");
	const data = path.join(root, "data");
	const file = path.join(data, "housing.db");
	const run = (program, args, from = root) =>
		launch(program, args, { root: from, now: NOW, seq: 1000 });
	/** A Rust read that must succeed. */
	const read = (line, from) => {
		const result = run(path.resolve(values.b), line.split(" "), from);
		const text = result.stdout.toString("utf8");
		assert.equal(result.exit, 0, `${line}: ${text}${result.stderr}`);
		return { stdout: result.stdout, data: JSON.parse(text).data };
	};
	const probe = async (name, body) => {
		try {
			console.log(`PASS ${name}: ${await body()}`);
		} catch (error) {
			console.log(`FAIL ${name}: ${error.message}`);
			process.exitCode = 1;
		}
	};
	// Every write made here, to be repeated on a copy that Rust never sees.
	const replay = [];

	await probe("1 uncommitted-row", () => {
		const before = read("queue");
		const [{ id }] = before.data.offers;
		const db = database(root);
		try {
			db.exec(`BEGIN IMMEDIATE; ${judge(id)}`);
			replay.push(judge(id));
			if (values.break === "1") db.exec("COMMIT");
			const during = read("queue").stdout;
			assert.ok(during.equals(before.stdout), "queue saw the open write");
			db.exec("COMMIT");
			const after = read("queue").stdout;
			assert.ok(!after.equals(before.stdout), "the row changes nothing");
			return "same stdout while uncommitted, another one after COMMIT";
		} finally {
			if (db.inTransaction) db.exec("COMMIT");
			db.close();
		}
	});

	await probe("2 rows-only-in-wal", () => {
		const db = database(root);
		try {
			db.pragma("wal_autocheckpoint = 0");
			db.exec(add(judged));
			replay.push(add(judged));
			// The database file without its WAL: an old copy, which lacks the rows.
			const stale = fresh("coexist-stale");
			fs.copyFileSync(file, path.join(stale, "data", "housing.db"));
			const old = database(stale);
			const count = "SELECT COUNT(*) FROM offers WHERE id = 'wal-offer'";
			const found = old.prepare(count).pluck().get();
			assert.equal(found, 0, "not only in WAL");
			old.close();
			const get = "offer get wal-offer";
			const seen = read(get, values.break === "2" ? stale : root);
			assert.equal(seen.data.offer.description, "only in the WAL");
			assert.equal(seen.data.interactions[0]?.id, "wal-reaction");
			const reference = run(tsMain, get.split(" ")).stdout;
			assert.ok(seen.stdout.equals(reference), "differs from TypeScript");
			const { size } = fs.statSync(`${file}-wal`);
			return `offer and reaction read from a ${size} byte WAL, as TypeScript`;
		} finally {
			db.close();
		}
	});

	await probe("3 reads-during-commits", async () => {
		const shared = new Int32Array(new SharedArrayBuffer(8));
		const split = values.break === "3";
		const workerData = { root, offer: judged, split, shared };
		const worker = new threads.Worker(import.meta.filename, { workerData });
		const exited = once(worker, "exit");
		const seen = [];
		try {
			await once(worker, "message");
			for (let i = 0; i < READS; i++) {
				const { offer, verdicts } = read(`offer get ${judged}`).data;
				const found = verdicts.find((v) => v.reason.startsWith("gen "));
				assert.equal(found?.reason, offer.description, "half commit");
				seen.push(Number(offer.description.slice(4)));
			}
		} finally {
			Atomics.store(shared, 0, 1);
			await exited;
			replay.push(stamp(judged, Atomics.load(shared, 1)).join("; "));
		}
		const older = seen.findIndex((n, i) => n < seen[i - 1]);
		assert.equal(older, -1, `read ${older} shows older rows`);
		const states = new Set(seen).size;
		assert.ok(states > READS / 2, `writer stalled: only ${states} states`);
		const last = Atomics.load(shared, 1);
		return `${READS} reads, ${states} different states, ${last} commits`;
	});

	await probe("4 nothing-written-by-rust", () => {
		const expected = fresh("coexist-expected");
		database(expected).exec(replay.join(";\n")).close();
		// With no writer around, a write by Rust shows in the file or in the WAL.
		const before = fs.readFileSync(file);
		for (const line of ["queue", "offer get wal-offer", "feed status"])
			read(line);
		if (values.break === "4")
			database(root).exec("UPDATE offers SET url = url || '#'").close();
		const size = (name) =>
			fs.statSync(path.join(data, name), { throwIfNoEntry: false })?.size;
		const left = fs.readdirSync(data).map((n) => `${n} (${size(n)} bytes)`);
		const wal = size("housing.db-wal") ?? 0;
		const same = fs.readFileSync(file).equals(before);
		const db = database(root, { readonly: true });
		const integrity = db.pragma("integrity_check", { simple: true });
		db.close();
		const dump = snapshot(root) === snapshot(expected);
		const state = [integrity, dump, same, wal].join(" ");
		assert.equal(state, "ok true true 0", "integrity dump file wal");
		return `integrity ok, dump as expected; left in data: ${left.join(", ")}`;
	});

	await probe("5 waits-for-a-lock", async () => {
		const hold = values.break === "5" ? 9000 : 1000;
		const workerData = { root, hold };
		const worker = new threads.Worker(import.meta.filename, { workerData });
		const exited = once(worker, "exit");
		await once(worker, "message");
		const start = performance.now();
		let waited;
		try {
			read("queue");
			waited = Math.round(performance.now() - start);
		} finally {
			await exited;
		}
		assert.ok(waited > hold / 2, `nothing to wait for: ${waited} ms`);
		return `read after ${waited} ms, with the lock held for ${hold}`;
	});
}

if (threads.isMainThread) await main();
else if (threads.workerData.hold) locker(threads.workerData);
else writer(threads.workerData);
