import type { Client } from "pg";
import { analysisTable } from "./analysis.js";
import { configTable } from "./config.js";
import { deadLetterTable } from "./dead-letter.js";
import { decisionTable } from "./decision.js";
import { dwellingTable } from "./dwelling.js";
import { feedCursorTable } from "./feed-cursor.js";
import { feedTable } from "./feed.js";
import { inviteTable, memberIdentityTable } from "./identity.js";
import { interactionTable } from "./interaction.js";
import { marketEventTable } from "./market-event.js";
import { memberProfileTable } from "./member-profile.js";
import { memberTable } from "./member.js";
import { offerVersionTable } from "./offer-version.js";
import { offerTable } from "./offer.js";
import { poolTable } from "./pool.js";
import { providersStateTable } from "./providers-state.js";
import { runTable } from "./run.js";
import { saleAreaTable, saleTable } from "./sale.js";
import { verdictTable } from "./verdict.js";
import { one, rows } from "./batch.js";

/** Persistence definition for one domain object. Owned by the store adapter. */
export interface TableDefinition {
	table: string;
	dependsOn: string[];
	statements: string[];
}

interface Migration {
	version: number;
	statements: string[];
}

const ENTITY_TABLES: TableDefinition[] = [
	dwellingTable,
	offerTable,
	offerVersionTable,
	memberTable,
	inviteTable,
	memberIdentityTable,
	decisionTable,
	poolTable,
	feedTable,
	feedCursorTable,
	configTable,
	memberProfileTable,
	verdictTable,
	runTable,
	deadLetterTable,
	analysisTable,
	interactionTable,
	marketEventTable,
	providersStateTable,
];

/** Seeds the built-in member the local CLI acts as. */
const SEED_DEFAULT_MEMBER = `
INSERT INTO members (id, name, role, created_at)
VALUES ('local', 'Local', 'admin', to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
ON CONFLICT (id) DO NOTHING`;

const MIGRATIONS: Migration[] = [
	{
		version: 1,
		statements: orderTables(ENTITY_TABLES).flatMap(
			(table) => table.statements,
		),
	},
	{ version: 2, statements: [SEED_DEFAULT_MEMBER] },
	{
		version: 3,
		statements: orderTables([saleTable, saleAreaTable]).flatMap(
			(table) => table.statements,
		),
	},
];

function latestVersion(): number {
	return MIGRATIONS.reduce(
		(max, migration) => Math.max(max, migration.version),
		0,
	);
}

/** Latest schema version. Derived from the migration list. */
export const SCHEMA_VERSION = latestVersion();

/** Orders table definitions so dependencies are created first. Tolerates unknown names, terminates on cycles. */
export function orderTables(tables: TableDefinition[]): TableDefinition[] {
	const byName = new Map(tables.map((table) => [table.table, table]));
	const ordered: TableDefinition[] = [];
	const visited = new Set<string>();
	for (const table of tables) visit(table);
	return ordered;

	function visit(table: TableDefinition): void {
		if (visited.has(table.table)) return;
		visited.add(table.table);
		for (const dependency of table.dependsOn) {
			const required = byName.get(dependency);
			if (required !== undefined) visit(required);
		}
		ordered.push(table);
	}
}

/** Applies pending migrations in order, atomically. Safe to run on every open. */
export async function migrate(client: Client): Promise<void> {
	await client.query(
		"CREATE TABLE IF NOT EXISTS _migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)",
	);
	const applied = await readAppliedVersions(client);
	const pending = MIGRATIONS.filter(
		(migration) => !applied.has(migration.version),
	);
	if (pending.length === 0) return;
	await client.query("BEGIN");
	try {
		for (const migration of pending) {
			for (const statement of migration.statements)
				await client.query(statement);
			await client.query(
				"INSERT INTO _migrations (version, applied_at) VALUES ($1, $2)",
				[migration.version, new Date().toISOString()],
			);
		}
		await client.query("COMMIT");
	} catch (error) {
		await client.query("ROLLBACK");
		throw error;
	}
}

async function readAppliedVersions(client: Client): Promise<Set<number>> {
	const applied = new Set<number>();
	const records = await rows(client, "SELECT version FROM _migrations");
	for (const record of records) {
		if (typeof record.version === "number") applied.add(record.version);
	}
	return applied;
}

/** Reads the schema version without writing. Null when the schema is missing. */
export async function readSchemaVersion(
	client: Client,
): Promise<number | null> {
	const exists = await one(
		client,
		"SELECT to_regclass('_migrations') AS name",
	);
	if (exists === undefined || exists.name === null) return null;
	const record = await one(
		client,
		"SELECT MAX(version) AS version FROM _migrations",
	);
	if (record !== undefined && typeof record.version === "number")
		return record.version;
	return 0;
}
