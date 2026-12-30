import crypto from "node:crypto";
import type { Client } from "pg";
import type { RunStats } from "../../../../core/ports/store.port.js";
import type { TableDefinition } from "./migrate.js";

/** Runs table. One record per pipeline execution. */
export const runTable: TableDefinition = {
	table: "runs",
	dependsOn: [],
	statements: [
		`CREATE TABLE IF NOT EXISTS runs (
	run_id TEXT PRIMARY KEY,
	provider TEXT NOT NULL,
	started_at TEXT NOT NULL,
	finished_at TEXT,
	stats TEXT
)`,
	],
};

/** Opens a run and returns its id. */
export async function startRun(
	client: Client,
	provider: string,
): Promise<string> {
	const runId = crypto.randomUUID();
	await client.query(
		"INSERT INTO runs (run_id, provider, started_at, finished_at, stats) VALUES ($1, $2, $3, NULL, NULL)",
		[runId, provider, new Date().toISOString()],
	);
	return runId;
}

/** Closes a run with its counters. */
export async function finishRun(
	client: Client,
	runId: string,
	stats: RunStats,
): Promise<void> {
	await client.query(
		"UPDATE runs SET finished_at = $1, stats = $2 WHERE run_id = $3",
		[new Date().toISOString(), JSON.stringify(stats), runId],
	);
}
