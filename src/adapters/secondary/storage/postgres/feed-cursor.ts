import type { Client } from "pg";
import type { FeedCursor } from "../../../../core/domain/feed.js";
import { one } from "./batch.js";
import type { TableDefinition } from "./migrate.js";

/** Feed cursor table. One member's place in the pool while filling the feed. */
export const feedCursorTable: TableDefinition = {
	table: "feed_cursor",
	dependsOn: ["members"],
	statements: [
		`CREATE TABLE IF NOT EXISTS feed_cursor (
	member_id TEXT PRIMARY KEY REFERENCES members(id),
	entered_at TEXT NOT NULL,
	offer_id TEXT NOT NULL
)`,
	],
};

interface FeedCursorRow {
	member_id: string;
	entered_at: string;
	offer_id: string;
}

/** Reads a member's pool bookmark, or null when they have not filled yet. */
export async function findFeedCursor(
	client: Client,
	memberId: string,
): Promise<FeedCursor | null> {
	const record = await one(
		client,
		"SELECT member_id, entered_at, offer_id FROM feed_cursor WHERE member_id = $1",
		[memberId],
	);
	if (record === undefined) return null;
	return toCursor(record as unknown as FeedCursorRow);
}

/** Writes a member's pool bookmark, replacing the previous one. */
export async function saveFeedCursor(
	client: Client,
	cursor: FeedCursor,
): Promise<void> {
	await client.query(
		`INSERT INTO feed_cursor (member_id, entered_at, offer_id)
		VALUES ($1, $2, $3)
		ON CONFLICT (member_id) DO UPDATE SET
		entered_at = EXCLUDED.entered_at, offer_id = EXCLUDED.offer_id`,
		[cursor.memberId, cursor.enteredAt, cursor.offerId],
	);
}

/** Clears a member's pool bookmark. */
export async function deleteFeedCursor(
	client: Client,
	memberId: string,
): Promise<void> {
	await client.query("DELETE FROM feed_cursor WHERE member_id = $1", [
		memberId,
	]);
}

function toCursor(row: FeedCursorRow): FeedCursor {
	return {
		memberId: row.member_id,
		enteredAt: row.entered_at,
		offerId: row.offer_id,
	};
}
