import type { Client } from "pg";
import type { Dwelling } from "../../../../core/domain/dwelling.js";
import { toDwelling, toDwellingRecord } from "../shared/dwelling-row.js";
import { one, rows, unique } from "./batch.js";
import type { TableDefinition } from "./migrate.js";

/** Dwellings table. One record per known place, keyed by normalized address. */
export const dwellingTable: TableDefinition = {
	table: "dwellings",
	dependsOn: [],
	statements: [
		`CREATE TABLE IF NOT EXISTS dwellings (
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
)`,
	],
};

/** Persists a dwelling, replacing on id conflict. */
export async function writeDwelling(
	client: Client,
	dwelling: Dwelling,
): Promise<void> {
	const record = toDwellingRecord(dwelling);
	await client.query(
		`INSERT INTO dwellings (id, address_key, address, size, rooms, layout, year_built, floor, floors_total, attributes)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
		ON CONFLICT (id) DO UPDATE SET address_key = EXCLUDED.address_key, address = EXCLUDED.address,
		size = EXCLUDED.size, rooms = EXCLUDED.rooms, layout = EXCLUDED.layout, year_built = EXCLUDED.year_built,
		floor = EXCLUDED.floor, floors_total = EXCLUDED.floors_total, attributes = EXCLUDED.attributes`,
		[
			record.id,
			record.address_key,
			record.address,
			record.size,
			record.rooms,
			record.layout,
			record.year_built,
			record.floor,
			record.floors_total,
			record.attributes,
		],
	);
}

/** Persists a dwelling. */
export async function saveDwelling(
	client: Client,
	dwelling: Dwelling,
): Promise<void> {
	return writeDwelling(client, dwelling);
}

/** Finds a dwelling by normalized address key. Null when unknown. */
export async function findDwellingByAddressKey(
	client: Client,
	addressKey: string,
): Promise<Dwelling | null> {
	const record = await one(
		client,
		"SELECT * FROM dwellings WHERE address_key = $1",
		[addressKey],
	);
	return record === undefined ? null : toDwelling(record);
}

/** Finds a dwelling by id. Null when unknown. */
export async function findDwellingById(
	client: Client,
	id: string,
): Promise<Dwelling | null> {
	const record = await one(client, "SELECT * FROM dwellings WHERE id = $1", [
		id,
	]);
	return record === undefined ? null : toDwelling(record);
}

/** Finds dwellings by normalized address keys. */
export async function findDwellingsByAddressKeys(
	client: Client,
	addressKeys: string[],
): Promise<Dwelling[]> {
	const keys = unique(addressKeys);
	if (keys.length === 0) return [];
	const records = await rows(
		client,
		"SELECT * FROM dwellings WHERE address_key = ANY($1::text[])",
		[keys],
	);
	return records.map((record) => toDwelling(record));
}
