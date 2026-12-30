import type Database from "better-sqlite3";
import type { Offer } from "../../../../core/domain/offer.js";
import {
	toOfferRecord,
	toStoredOffer,
	type StoredOffer,
} from "../shared/offer-row.js";
import { chunks, placeholders } from "./batch.js";
import type { TableDefinition } from "./migrate.js";
import {
	insertVersions,
	listVersions,
	listVersionsForOffers,
} from "./offer-version.js";

export { toStoredOffer };

/** Offers table. One record per market sighting, versioned in offer_versions. */
export const offerTable: TableDefinition = {
	table: "offers",
	dependsOn: ["dwellings"],
	createTable: `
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
	UNIQUE(provider, listing_id)
);`,
};

/** Writes an offer record and any new versions. Re-writing is idempotent. */
export function writeOffer(database: Database.Database, offer: Offer): void {
	upsertOfferRecord(database, offer);
	insertVersions(database, offer.id, offer.versions);
}

/** Persists an offer and any new versions in one transaction. */
export async function saveOffer(
	database: Database.Database,
	offer: Offer,
): Promise<void> {
	const save = database.transaction(() => writeOffer(database, offer));
	save();
}

function upsertOfferRecord(database: Database.Database, offer: Offer): void {
	const record = toOfferRecord(offer);
	database
		.prepare(
			`INSERT INTO offers (id, dwelling_id, provider, listing_id, url, market, price, images, description, posted_at, fetched_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET dwelling_id = excluded.dwelling_id, provider = excluded.provider,
			listing_id = excluded.listing_id, url = excluded.url, market = excluded.market, price = excluded.price,
			images = excluded.images, description = excluded.description, posted_at = excluded.posted_at,
			fetched_at = excluded.fetched_at`,
		)
		.run(
			record.id,
			record.dwelling_id,
			record.provider,
			record.listing_id,
			record.url,
			record.market,
			record.price,
			record.images,
			record.description,
			record.posted_at,
			record.fetched_at,
		);
}

/** Loads a full offer with its versions. Null when unknown. */
export async function findOffer(
	database: Database.Database,
	id: string,
): Promise<Offer | null> {
	const record: unknown = database
		.prepare("SELECT * FROM offers WHERE id = ?")
		.get(id);
	if (record === undefined) return null;
	return assembleOffer(database, toStoredOffer(record));
}

function assembleOffer(database: Database.Database, base: StoredOffer): Offer {
	return { ...base, versions: listVersions(database, base.id) };
}

/** Finds offers by id, with their versions. */
export async function findOffers(
	database: Database.Database,
	ids: string[],
): Promise<Offer[]> {
	const unique = [...new Set(ids)];
	if (unique.length === 0) return [];
	const records: unknown[] = [];
	for (const batch of chunks(unique, 200)) {
		records.push(
			...database
				.prepare(
					`SELECT * FROM offers WHERE id IN (${placeholders(batch.length)})`,
				)
				.all(...batch),
		);
	}
	const stored = records.map((record) => toStoredOffer(record));
	const versions = listVersionsForOffers(
		database,
		stored.map((offer) => offer.id),
	);
	return stored.map((offer) => ({
		...offer,
		versions: versions.get(offer.id) ?? [],
	}));
}

/** Resolves an offer by provider and listing id. Null when unknown. */
export async function findOfferByListing(
	database: Database.Database,
	provider: string,
	listingId: string,
): Promise<Offer | null> {
	const record: unknown = database
		.prepare("SELECT id FROM offers WHERE provider = ? AND listing_id = ?")
		.get(provider, listingId);
	if (!hasId(record)) return null;
	return findOffer(database, record.id);
}

/** Finds offers by provider and listing ids, with their versions. */
export async function findOffersByListing(
	database: Database.Database,
	provider: string,
	listingIds: string[],
): Promise<Offer[]> {
	const unique = [...new Set(listingIds)];
	if (unique.length === 0) return [];
	const records: unknown[] = [];
	for (const batch of chunks(unique, 200)) {
		records.push(
			...database
				.prepare(
					`SELECT * FROM offers WHERE provider = ? AND listing_id IN (${placeholders(batch.length)})`,
				)
				.all(provider, ...batch),
		);
	}
	const stored = records.map((record) => toStoredOffer(record));
	const versions = listVersionsForOffers(
		database,
		stored.map((offer) => offer.id),
	);
	return stored.map((offer) => ({
		...offer,
		versions: versions.get(offer.id) ?? [],
	}));
}

function hasId(record: unknown): record is { id: string } {
	return (
		typeof record === "object" &&
		record !== null &&
		"id" in record &&
		typeof record.id === "string"
	);
}

/** Lists recent offer ids, newest first. */
export function listOfferIds(
	database: Database.Database,
	limit: number,
): string[] {
	const records: unknown[] = database
		.prepare("SELECT id FROM offers ORDER BY fetched_at DESC LIMIT ?")
		.all(limit);
	return records.flatMap((record) => (hasId(record) ? [record.id] : []));
}
