import type { Client } from "pg";
import { FEED_STATES, type FeedEntry } from "../../../../core/domain/feed.js";
import type { FeedOffer } from "../../../../core/ports/store.port.js";
import { toStoredOffer } from "../shared/offer-row.js";
import { parseEnum } from "../shared/record.js";
import { chunks, countFrom, one, rows, unique, valuesClause } from "./batch.js";
import type { TableDefinition } from "./migrate.js";
import { inTransaction } from "./offer.js";
import { listVersionsForOffers } from "./offer-version.js";

/** Feed table. One member's disposable filter result over the pool. */
export const feedTable: TableDefinition = {
	table: "feed",
	dependsOn: ["members", "offers"],
	statements: [
		`CREATE TABLE IF NOT EXISTS feed (
	member_id TEXT NOT NULL REFERENCES members(id),
	offer_id TEXT NOT NULL REFERENCES offers(id),
	added_at TEXT NOT NULL,
	state TEXT NOT NULL,
	PRIMARY KEY (member_id, offer_id)
)`,
		`CREATE INDEX IF NOT EXISTS feed_member_added ON feed (member_id, added_at DESC, offer_id DESC)`,
		`CREATE INDEX IF NOT EXISTS feed_member_state_added ON feed (member_id, state, added_at DESC, offer_id DESC)`,
	],
};

interface FeedRow {
	member_id: string;
	offer_id: string;
	added_at: string;
	state: string;
}

/** Adds an offer to a member's feed. Idempotent: a re-seen offer keeps its first entry. */
export async function addToFeed(
	client: Client,
	entry: FeedEntry,
): Promise<void> {
	await client.query(
		`INSERT INTO feed (member_id, offer_id, added_at, state)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (member_id, offer_id) DO NOTHING`,
		[entry.memberId, entry.offerId, entry.addedAt, entry.state],
	);
}

/** Adds feed entries idempotently in one transaction. */
export async function addFeedEntries(
	client: Client,
	entries: FeedEntry[],
): Promise<void> {
	if (entries.length === 0) return;
	await inTransaction(client, async () => {
		for (const batch of chunks(entries, 100)) {
			const values = batch.flatMap((entry) => [
				entry.memberId,
				entry.offerId,
				entry.addedAt,
				entry.state,
			]);
			await client.query(
				`INSERT INTO feed (member_id, offer_id, added_at, state)
				VALUES ${valuesClause(4, batch.length)}
				ON CONFLICT (member_id, offer_id) DO NOTHING`,
				values,
			);
		}
	});
}

/** Reads a member's feed entry for an offer, or null when the offer is not in their feed. */
export async function findFeedEntry(
	client: Client,
	memberId: string,
	offerId: string,
): Promise<FeedEntry | null> {
	const record = await one(
		client,
		`SELECT member_id, offer_id, added_at, state FROM feed
		WHERE member_id = $1 AND offer_id = $2`,
		[memberId, offerId],
	);
	return record === undefined ? null : toEntry(record as unknown as FeedRow);
}

/** Reads a member's feed entries for the given offers in one lookup. */
export async function findFeedEntries(
	client: Client,
	memberId: string,
	offerIds: string[],
): Promise<FeedEntry[]> {
	const ids = unique(offerIds);
	if (ids.length === 0) return [];
	const records = await rows(
		client,
		`SELECT member_id, offer_id, added_at, state FROM feed
		WHERE member_id = $1 AND offer_id = ANY($2::text[])`,
		[memberId, ids],
	);
	return records.map((record) => toEntry(record as unknown as FeedRow));
}

/** Lists a member's feed entries, newest first, capped by a limit. */
export async function listFeedEntries(
	client: Client,
	memberId: string,
	limit: number,
): Promise<FeedEntry[]> {
	const records = await rows(
		client,
		`SELECT member_id, offer_id, added_at, state FROM feed
		WHERE member_id = $1 ORDER BY added_at DESC, offer_id DESC LIMIT $2`,
		[memberId, limit],
	);
	return records.map((record) => toEntry(record as unknown as FeedRow));
}

/** Lists a member's feed entries with their offers, newest first, in two queries. */
export async function listFeedOffers(
	client: Client,
	memberId: string,
	limit: number,
): Promise<FeedOffer[]> {
	const records = await rows(
		client,
		`SELECT f.added_at AS added_at, f.state AS state,
		o.id AS id, o.dwelling_id AS dwelling_id, o.provider AS provider,
		o.listing_id AS listing_id, o.url AS url, o.market AS market,
		o.price AS price, o.images AS images, o.description AS description,
		o.posted_at AS posted_at, o.fetched_at AS fetched_at
		FROM feed f JOIN offers o ON o.id = f.offer_id
		WHERE f.member_id = $1
		ORDER BY f.added_at DESC, md5(f.member_id || ':' || f.offer_id), f.offer_id LIMIT $2`,
		[memberId, limit],
	);
	const stored = records.map((record) => ({
		row: record as unknown as { added_at: string; state: string },
		offer: toStoredOffer(record),
	}));
	const versions = await listVersionsForOffers(
		client,
		stored.map(({ offer }) => offer.id),
	);
	return stored.map(({ row, offer }) => ({
		offer: { ...offer, versions: versions.get(offer.id) ?? [] },
		feed: {
			memberId,
			offerId: offer.id,
			addedAt: row.added_at,
			state: parseEnum("feed", offer.id, "state", row.state, FEED_STATES),
		},
	}));
}

function toEntry(row: FeedRow): FeedEntry {
	return {
		memberId: row.member_id,
		offerId: row.offer_id,
		addedAt: row.added_at,
		state: parseEnum("feed", row.offer_id, "state", row.state, FEED_STATES),
	};
}

/** Deletes every entry in a member's feed. */
export async function clearFeed(
	client: Client,
	memberId: string,
): Promise<void> {
	await client.query("DELETE FROM feed WHERE member_id = $1", [memberId]);
}

/** Counts every offer in a member's feed. */
export async function countFeed(
	client: Client,
	memberId: string,
): Promise<number> {
	const record = await one(
		client,
		"SELECT COUNT(*)::int AS count FROM feed WHERE member_id = $1",
		[memberId],
	);
	return countFrom(record);
}

/** Counts the feed offers a member has not judged yet (a reaction is not a judgment). */
export async function countUnjudged(
	client: Client,
	memberId: string,
): Promise<number> {
	const record = await one(
		client,
		`SELECT COUNT(*)::int AS count FROM feed f
		LEFT JOIN decisions d
			ON d.member_id = f.member_id AND d.offer_id = f.offer_id
		WHERE f.member_id = $1 AND d.market_status IS NULL`,
		[memberId],
	);
	return countFrom(record);
}
