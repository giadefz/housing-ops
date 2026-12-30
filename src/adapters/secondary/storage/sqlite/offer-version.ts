import type Database from "better-sqlite3";
import type { OfferVersion } from "../../../../core/domain/offer.js";
import {
	toOfferVersion,
	toOfferVersionRecord,
} from "../shared/offer-version-row.js";
import { chunks } from "./batch.js";
import type { TableDefinition } from "./migrate.js";

/** Offer versions table. Immutable snapshots, one record per fetch. */
export const offerVersionTable: TableDefinition = {
	table: "offer_versions",
	dependsOn: ["offers"],
	createTable: `
CREATE TABLE offer_versions (
	offer_id TEXT NOT NULL REFERENCES offers(id),
	version INTEGER NOT NULL,
	fetched_at TEXT NOT NULL,
	price TEXT NOT NULL,
	payload TEXT,
	PRIMARY KEY (offer_id, version)
);`,
};

const VERSION_BATCH_ROWS = 100;

/** Inserts versions unless they already exist, batching into one statement. */
export function insertVersions(
	database: Database.Database,
	offerId: string,
	versions: OfferVersion[],
): void {
	for (const batch of chunks(versions, VERSION_BATCH_ROWS))
		insertVersionBatch(database, offerId, batch);
}

function insertVersionBatch(
	database: Database.Database,
	offerId: string,
	versions: OfferVersion[],
): void {
	if (versions.length === 0) return;
	const rows = versions.map(() => "(?, ?, ?, ?, ?)").join(", ");
	const values = versions.flatMap((version) => {
		const record = toOfferVersionRecord(offerId, version);
		return [
			record.offer_id,
			record.version,
			record.fetched_at,
			record.price,
			record.payload,
		];
	});
	database
		.prepare(
			`INSERT OR IGNORE INTO offer_versions (offer_id, version, fetched_at, price, payload) VALUES ${rows}`,
		)
		.run(...values);
}

/** Lists an offer's versions in order. */
export function listVersions(
	database: Database.Database,
	offerId: string,
): OfferVersion[] {
	const records: unknown[] = database
		.prepare(
			"SELECT * FROM offer_versions WHERE offer_id = ? ORDER BY version",
		)
		.all(offerId);
	return records.map((record) => toOfferVersion(record));
}

/** Lists versions for many offers in one query, keyed by offer id. */
export function listVersionsForOffers(
	database: Database.Database,
	offerIds: string[],
): Map<string, OfferVersion[]> {
	const versions = new Map<string, OfferVersion[]>();
	if (offerIds.length === 0) return versions;
	const placeholders = offerIds.map(() => "?").join(", ");
	const records: unknown[] = database
		.prepare(
			`SELECT * FROM offer_versions WHERE offer_id IN (${placeholders})
			ORDER BY offer_id, version`,
		)
		.all(...offerIds);
	for (const record of records) {
		const offerId = offerIdOf(record);
		const list = versions.get(offerId) ?? [];
		list.push(toOfferVersion(record));
		versions.set(offerId, list);
	}
	return versions;
}

function offerIdOf(record: unknown): string {
	if (
		typeof record === "object" &&
		record !== null &&
		"offer_id" in record &&
		typeof record.offer_id === "string"
	) {
		return record.offer_id;
	}
	return "unknown";
}
