import type { Client } from "pg";
import { ConfigSchema, type Config } from "../../../../core/schemas/config.js";
import { CorruptRecordError, requireJson } from "../shared/record.js";
import { one } from "./batch.js";
import type { TableDefinition } from "./migrate.js";

/** Config table. One row holding the shared, admin-editable config document. */
export const configTable: TableDefinition = {
	table: "config",
	dependsOn: [],
	statements: [
		`CREATE TABLE IF NOT EXISTS config (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	document TEXT NOT NULL
)`,
	],
};

/** Reads the shared config, or null when the instance has not been initialized. */
export async function readConfig(client: Client): Promise<Config | null> {
	const row = await one(client, "SELECT document FROM config WHERE id = 1");
	if (row === undefined || typeof row.document !== "string") return null;
	const document = requireJson<unknown>(
		"config",
		"1",
		"document",
		row.document,
	);
	const parsed = ConfigSchema.safeParse(document);
	if (!parsed.success)
		throw new CorruptRecordError("config", "1", parsed.error.message);
	return parsed.data;
}

/** Writes the shared config, replacing the previous document. */
export async function writeConfig(
	client: Client,
	config: Config,
): Promise<void> {
	await client.query(
		`INSERT INTO config (id, document) VALUES (1, $1)
		ON CONFLICT (id) DO UPDATE SET document = EXCLUDED.document`,
		[JSON.stringify(config)],
	);
}
