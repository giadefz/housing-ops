import type Database from "better-sqlite3";
import type { Dwelling } from "../../../../core/domain/dwelling.js";
import { toDwelling, toDwellingRecord } from "../shared/dwelling-row.js";
import { chunks, placeholders } from "./batch.js";
import type { TableDefinition } from "./migrate.js";

export { toDwelling };

/** Dwellings table. One record per known place, keyed by normalized address. */
export const dwellingTable: TableDefinition = {
	table: "dwellings",
	dependsOn: [],
	createTable: `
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
);`,
};

/** Persists a dwelling, replacing on id conflict. */
export function writeDwelling(
	database: Database.Database,
	dwelling: Dwelling,
): void {
	const record = toDwellingRecord(dwelling);
	database
		.prepare(
			`INSERT INTO dwellings (id, address_key, address, size, rooms, layout, year_built, floor, floors_total, attributes)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET address_key = excluded.address_key, address = excluded.address,
			size = excluded.size, rooms = excluded.rooms, layout = excluded.layout, year_built = excluded.year_built,
			floor = excluded.floor, floors_total = excluded.floors_total, attributes = excluded.attributes`,
		)
		.run(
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
		);
}

/** Persists a dwelling, replacing on id conflict. */
export async function saveDwelling(
	database: Database.Database,
	dwelling: Dwelling,
): Promise<void> {
	writeDwelling(database, dwelling);
}

/** Finds a dwelling by normalized address key. Null when unknown. */
export async function findDwellingByAddressKey(
	database: Database.Database,
	addressKey: string,
): Promise<Dwelling | null> {
	const record: unknown = database
		.prepare("SELECT * FROM dwellings WHERE address_key = ?")
		.get(addressKey);
	if (record === undefined) return null;
	return toDwelling(record);
}

/** Finds dwellings by normalized address keys. */
export async function findDwellingsByAddressKeys(
	database: Database.Database,
	addressKeys: string[],
): Promise<Dwelling[]> {
	const dwellings: Dwelling[] = [];
	for (const chunk of chunks(unique(addressKeys), 200)) {
		const records: unknown[] = database
			.prepare(
				`SELECT * FROM dwellings WHERE address_key IN (${placeholders(chunk.length)})`,
			)
			.all(...chunk);
		dwellings.push(...records.map((record) => toDwelling(record)));
	}
	return dwellings;
}

function unique(values: string[]): string[] {
	return [...new Set(values)];
}

/** Finds a dwelling by id. Null when unknown. */
export async function findDwellingById(
	database: Database.Database,
	id: string,
): Promise<Dwelling | null> {
	const record: unknown = database
		.prepare("SELECT * FROM dwellings WHERE id = ?")
		.get(id);
	if (record === undefined) return null;
	return toDwelling(record);
}
