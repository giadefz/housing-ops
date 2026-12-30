import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Result } from "../src/adapters/primary/shared/result.js";
import { runCli } from "../src/adapters/primary/cli/run.js";
import { createApplication } from "../src/bundled.js";
import { DEFAULT_MEMBER_ID } from "../src/core/domain/member.js";
import type {
	InitResult,
	QueueResult,
	ValidationReport,
} from "../src/core/ports/application.port.js";
import { readSchemaVersion } from "../src/adapters/secondary/storage/sqlite/migrate.js";

let roots: string[] = [];
afterEach(() => {
	for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
	roots = [];
});

async function cli<T>(root: string, ...argv: string[]): Promise<Result<T>> {
	const app = await createApplication(root, "cli");
	const chunks: string[] = [];
	const write = vi
		.spyOn(process.stdout, "write")
		.mockImplementation((chunk): boolean => {
			chunks.push(String(chunk));
			return true;
		});
	try {
		await runCli(app, ["node", "housing-ops", ...argv]);
	} finally {
		write.mockRestore();
	}
	return JSON.parse(chunks.join("")) as Result<T>;
}

function writeLegacyConfig(root: string): void {
	const directory = path.join(root, "config");
	fs.mkdirSync(directory, { recursive: true });
	fs.writeFileSync(
		path.join(directory, "profile.yml"),
		`version: 1
market: rent
country: ie
budget:
  max: 2200
  currency: EUR
areas:
  - Dublin 8
gate: true
recheckHours: 48
`,
	);
	fs.writeFileSync(
		path.join(directory, "pipeline.yml"),
		`version: 1
filters:
  - id: budget
    enabled: true
    missing: skip
`,
	);
	fs.writeFileSync(
		path.join(directory, "providers.yml"),
		"version: 1\nproviders: []\n",
	);
	fs.writeFileSync(
		path.join(directory, "publishers.yml"),
		"version: 1\npublishers: []\n",
	);
}

function writeLegacyDatabase(root: string): void {
	const directory = path.join(root, "data");
	fs.mkdirSync(directory, { recursive: true });
	const database = new Database(path.join(directory, "housing.db"));
	try {
		database.exec(`
			CREATE TABLE _migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
			INSERT INTO _migrations (version, applied_at) VALUES (1, 'x');
			CREATE TABLE dwellings (
				id TEXT PRIMARY KEY,
				address_key TEXT NOT NULL UNIQUE,
				address TEXT NOT NULL,
				size TEXT,
				rooms TEXT,
				layout TEXT NOT NULL,
				year_built INTEGER,
				floor INTEGER,
				floors_total INTEGER,
				attributes TEXT NOT NULL
			);
			CREATE TABLE offers (
				id TEXT PRIMARY KEY,
				dwelling_id TEXT NOT NULL REFERENCES dwellings(id),
				provider TEXT NOT NULL,
				listing_id TEXT NOT NULL,
				url TEXT NOT NULL,
				market TEXT NOT NULL,
				price TEXT NOT NULL,
				images TEXT NOT NULL,
				description TEXT NOT NULL DEFAULT '',
				posted_at TEXT,
				fetched_at TEXT NOT NULL,
				status TEXT NOT NULL,
				user_status TEXT NOT NULL DEFAULT 'none',
				UNIQUE(provider, listing_id)
			);
			CREATE TABLE offer_versions (
				offer_id TEXT NOT NULL REFERENCES offers(id),
				version INTEGER NOT NULL,
				fetched_at TEXT NOT NULL,
				price TEXT NOT NULL,
				payload TEXT,
				PRIMARY KEY (offer_id, version)
			);
			CREATE TABLE verdicts (
				run_id TEXT NOT NULL,
				offer_id TEXT NOT NULL REFERENCES offers(id),
				filter_id TEXT NOT NULL,
				outcome TEXT NOT NULL,
				reason TEXT NOT NULL DEFAULT ''
			);
			CREATE TABLE runs (
				run_id TEXT PRIMARY KEY,
				provider TEXT NOT NULL,
				started_at TEXT NOT NULL,
				finished_at TEXT,
				stats TEXT
			);
			CREATE TABLE dead_letter (
				id TEXT PRIMARY KEY,
				run_id TEXT NOT NULL,
				provider TEXT NOT NULL,
				payload TEXT NOT NULL,
				error TEXT NOT NULL,
				received_at TEXT NOT NULL
			);
			CREATE TABLE market_events (
				id TEXT PRIMARY KEY,
				offer_id TEXT NOT NULL REFERENCES offers(id),
				outcome TEXT NOT NULL,
				observed_at TEXT NOT NULL,
				run_id TEXT
			);
			CREATE TABLE providers_state (
				provider_id TEXT PRIMARY KEY,
				last_run TEXT,
				last_ok TEXT,
				health TEXT NOT NULL DEFAULT 'unknown',
				consecutive_failures INTEGER NOT NULL DEFAULT 0
			);
			CREATE TABLE analyses (
				id TEXT PRIMARY KEY,
				offer_id TEXT NOT NULL REFERENCES offers(id),
				tier TEXT NOT NULL,
				verdict TEXT NOT NULL,
				reason TEXT NOT NULL DEFAULT '',
				pros TEXT NOT NULL,
				cons TEXT NOT NULL,
				price_assessment TEXT,
				red_flags TEXT,
				recommendation TEXT,
				confidence REAL,
				author TEXT NOT NULL,
				created_at TEXT NOT NULL
			);
			CREATE TABLE interactions (
				id TEXT PRIMARY KEY,
				offer_id TEXT NOT NULL REFERENCES offers(id),
				action TEXT NOT NULL,
				reason TEXT,
				created_at TEXT NOT NULL
			);
			INSERT INTO dwellings (id, address_key, address, layout, attributes)
			VALUES ('dw', 'k', '{"freeText":"12 Main Street, Dublin 8"}', 'apartment', '{"ber":"B"}');
			INSERT INTO offers (id, dwelling_id, provider, listing_id, url, market, price, images, fetched_at, status, user_status)
			VALUES
				('o1', 'dw', 'daft', 'l1', 'u', 'rent',
					'{"amount":2000,"currency":"EUR","period":"month"}', '[]', '2026-10-01T00:00:00.000Z',
					'shortlisted', 'viewing_requested'),
				('o2', 'dw', 'daft', 'l2', 'u', 'rent',
					'{"amount":2000,"currency":"EUR","period":"month"}', '[]', '2026-10-02T00:00:00.000Z',
					'pending', 'none');
			INSERT INTO analyses (id, offer_id, tier, verdict, reason, pros, cons, author, created_at)
			VALUES ('a1', 'o1', 'triage', 'screened', '', '[]', '[]', 'agent', 't');
			INSERT INTO interactions (id, offer_id, action, created_at)
			VALUES ('i1', 'o1', 'viewed', 't');
		`);
	} finally {
		database.close();
	}
}

describe("legacy workspace migration", () => {
	it("turns a v1 workspace into an instance with the local admin and its history", async () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), "housing-ops-old-"));
		roots.push(root);
		writeLegacyConfig(root);
		writeLegacyDatabase(root);

		const imported = await cli<InitResult>(
			root,
			"config",
			"import",
			"--name",
			"Home",
		);
		if (!imported.ok) throw new Error(JSON.stringify(imported.error));
		expect(imported.data).toEqual({
			instance: {
				version: 1,
				name: "Home",
				country: "ie",
				market: "rent",
				interfaces: ["cli"],
			},
			database: "data/housing.db",
		});
		expect(fs.existsSync(path.join(root, "instance.yml"))).toBe(true);
		expect(
			readSchemaVersion(path.join(root, "data", "housing.db")),
		).toBeGreaterThan(1);

		const validate = await cli<ValidationReport>(root, "validate");
		if (!validate.ok) throw new Error(JSON.stringify(validate.error));
		expect(validate.data.findings.filter((finding) => !finding.ok)).toEqual(
			[],
		);

		const queue = await cli<QueueResult>(root, "queue");
		if (!queue.ok) throw new Error(JSON.stringify(queue.error));
		expect(queue.data.offers.map((offer) => offer.id)).toEqual(["o2"]);
		expect(queue.data.total).toBe(1);

		const history = await cli<{
			decision?: { marketStatus?: string; userStatus: string };
			analyses: unknown[];
			interactions: unknown[];
		}>(root, "offer", "get", "o1");
		if (!history.ok) throw new Error(JSON.stringify(history.error));
		expect(history.data.decision).toMatchObject({
			marketStatus: "shortlisted",
			userStatus: "viewing_requested",
		});
		expect(history.data.analyses).toHaveLength(1);
		expect(history.data.interactions).toHaveLength(1);

		const directory = await cli<{
			members: Array<{ id: string; role: string }>;
			invites: unknown[];
		}>(root, "member", "list");
		if (!directory.ok) throw new Error(JSON.stringify(directory.error));
		expect(directory.data.members.map((member) => member.id)).toEqual([
			DEFAULT_MEMBER_ID,
		]);
		expect(directory.data.invites).toEqual([]);
	});
});
