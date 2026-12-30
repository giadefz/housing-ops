import type { Client } from "pg";
import type { OfferVersion } from "../../../../core/domain/offer.js";
import {
	toOfferVersion,
	toOfferVersionRecord,
} from "../shared/offer-version-row.js";
import { chunks, rows, unique, valuesClause } from "./batch.js";
import type { TableDefinition } from "./migrate.js";

/** Offer versions table. Immutable snapshots, one record per fetch. */
export const offerVersionTable: TableDefinition = {
	table: "offer_versions",
	dependsOn: ["offers"],
	statements: [
		`CREATE TABLE IF NOT EXISTS offer_versions (
	offer_id TEXT NOT NULL REFERENCES offers(id),
	version INTEGER NOT NULL,
	fetched_at TEXT NOT NULL,
	price TEXT NOT NULL,
	payload TEXT,
	PRIMARY KEY (offer_id, version)
)`,
	],
};

const VERSION_BATCH_ROWS = 100;

/** Inserts versions unless they already exist, batching into one statement. */
export async function insertVersions(
	client: Client,
	offerId: string,
	versions: OfferVersion[],
): Promise<void> {
	for (const batch of chunks(versions, VERSION_BATCH_ROWS)) {
		if (batch.length === 0) continue;
		const values = batch.flatMap((version) => {
			const record = toOfferVersionRecord(offerId, version);
			return [
				record.offer_id,
				record.version,
				record.fetched_at,
				record.price,
				record.payload,
			];
		});
		await client.query(
			`INSERT INTO offer_versions (offer_id, version, fetched_at, price, payload)
			VALUES ${valuesClause(5, batch.length)}
			ON CONFLICT (offer_id, version) DO NOTHING`,
			values,
		);
	}
}

/** Lists an offer's versions in order. */
export async function listVersions(
	client: Client,
	offerId: string,
): Promise<OfferVersion[]> {
	const records = await rows(
		client,
		"SELECT * FROM offer_versions WHERE offer_id = $1 ORDER BY version",
		[offerId],
	);
	return records.map((record) => toOfferVersion(record));
}

/** Lists versions for many offers in one query, keyed by offer id. */
export async function listVersionsForOffers(
	client: Client,
	offerIds: string[],
): Promise<Map<string, OfferVersion[]>> {
	const versions = new Map<string, OfferVersion[]>();
	const ids = unique(offerIds);
	if (ids.length === 0) return versions;
	const records = await rows(
		client,
		`SELECT * FROM offer_versions WHERE offer_id = ANY($1::text[])
		ORDER BY offer_id, version`,
		[ids],
	);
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
