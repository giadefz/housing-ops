import type { Client } from "pg";
import type { Offer } from "../../../../core/domain/offer.js";
import {
	toOfferRecord,
	toStoredOffer,
	type StoredOffer,
} from "../shared/offer-row.js";
import { one, rows, unique } from "./batch.js";
import type { TableDefinition } from "./migrate.js";
import {
	insertVersions,
	listVersions,
	listVersionsForOffers,
} from "./offer-version.js";

/** Offers table. One record per market sighting, versioned in offer_versions. */
export const offerTable: TableDefinition = {
	table: "offers",
	dependsOn: ["dwellings"],
	statements: [
		`CREATE TABLE IF NOT EXISTS offers (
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
)`,
		`CREATE INDEX IF NOT EXISTS offers_fetched_at ON offers (fetched_at DESC, id DESC)`,
	],
};

/** Writes an offer record and any new versions. Re-writing is idempotent. */
export async function writeOffer(client: Client, offer: Offer): Promise<void> {
	const record = toOfferRecord(offer);
	await client.query(
		`INSERT INTO offers (id, dwelling_id, provider, listing_id, url, market, price, images, description, posted_at, fetched_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
		ON CONFLICT (id) DO UPDATE SET dwelling_id = EXCLUDED.dwelling_id, provider = EXCLUDED.provider,
		listing_id = EXCLUDED.listing_id, url = EXCLUDED.url, market = EXCLUDED.market, price = EXCLUDED.price,
		images = EXCLUDED.images, description = EXCLUDED.description, posted_at = EXCLUDED.posted_at,
		fetched_at = EXCLUDED.fetched_at`,
		[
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
		],
	);
	await insertVersions(client, offer.id, offer.versions);
}

/** Persists an offer and any new versions in one transaction. */
export async function saveOffer(client: Client, offer: Offer): Promise<void> {
	await inTransaction(client, () => writeOffer(client, offer));
}

/** Runs work inside a transaction, rolling back on failure. */
export async function inTransaction<T>(
	client: Client,
	work: () => Promise<T>,
): Promise<T> {
	await client.query("BEGIN");
	try {
		const result = await work();
		await client.query("COMMIT");
		return result;
	} catch (error) {
		await client.query("ROLLBACK");
		throw error;
	}
}

/** Loads a full offer with its versions. Null when unknown. */
export async function findOffer(
	client: Client,
	id: string,
): Promise<Offer | null> {
	const record = await one(client, "SELECT * FROM offers WHERE id = $1", [
		id,
	]);
	if (record === undefined) return null;
	return assembleOffer(client, toStoredOffer(record));
}

async function assembleOffer(
	client: Client,
	base: StoredOffer,
): Promise<Offer> {
	return {
		...base,
		versions: await listVersions(client, base.id),
	};
}

/** Resolves an offer by provider and listing id. Null when unknown. */
export async function findOfferByListing(
	client: Client,
	provider: string,
	listingId: string,
): Promise<Offer | null> {
	const record = await one(
		client,
		"SELECT id FROM offers WHERE provider = $1 AND listing_id = $2",
		[provider, listingId],
	);
	if (!hasId(record)) return null;
	return findOffer(client, record.id);
}

/** Finds offers by id, with their versions. */
export async function findOffers(
	client: Client,
	ids: string[],
): Promise<Offer[]> {
	const uniqueIds = unique(ids);
	if (uniqueIds.length === 0) return [];
	const records = await rows(
		client,
		"SELECT * FROM offers WHERE id = ANY($1::text[])",
		[uniqueIds],
	);
	const stored = records.map((record) => toStoredOffer(record));
	return attachVersions(client, stored);
}

/** Finds offers by provider and listing ids, with their versions. */
export async function findOffersByListing(
	client: Client,
	provider: string,
	listingIds: string[],
): Promise<Offer[]> {
	const uniqueIds = unique(listingIds);
	if (uniqueIds.length === 0) return [];
	const records = await rows(
		client,
		"SELECT * FROM offers WHERE provider = $1 AND listing_id = ANY($2::text[])",
		[provider, uniqueIds],
	);
	const stored = records.map((record) => toStoredOffer(record));
	return attachVersions(client, stored);
}

async function attachVersions(
	client: Client,
	stored: StoredOffer[],
): Promise<Offer[]> {
	const versions = await listVersionsForOffers(
		client,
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
