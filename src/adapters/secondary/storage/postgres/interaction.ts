import type { Client } from "pg";
import type { Interaction } from "../../../../core/domain/analysis.js";
import {
	toInteraction,
	toInteractionRecord,
} from "../shared/interaction-row.js";
import { rows } from "./batch.js";
import type { TableDefinition } from "./migrate.js";

/** Interactions table. Recorded user reactions on offers, append-only. */
export const interactionTable: TableDefinition = {
	table: "interactions",
	dependsOn: ["members", "offers"],
	statements: [
		`CREATE TABLE IF NOT EXISTS interactions (
	id TEXT PRIMARY KEY,
	member_id TEXT NOT NULL REFERENCES members(id),
	offer_id TEXT NOT NULL REFERENCES offers(id),
	action TEXT NOT NULL,
	reason TEXT,
	created_at TEXT NOT NULL
)`,
		`CREATE INDEX IF NOT EXISTS interactions_member_offer ON interactions (member_id, offer_id, created_at)`,
		`CREATE INDEX IF NOT EXISTS interactions_member_action_offer ON interactions (member_id, action, offer_id)`,
	],
};

/** Appends an interaction. */
export async function recordInteraction(
	client: Client,
	interaction: Interaction,
): Promise<void> {
	const record = toInteractionRecord(interaction);
	await client.query(
		"INSERT INTO interactions (id, member_id, offer_id, action, reason, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
		[
			record.id,
			record.member_id,
			record.offer_id,
			record.action,
			record.reason,
			record.created_at,
		],
	);
}

/** Lists a member's interactions on an offer, in order. */
export async function listInteractions(
	client: Client,
	memberId: string,
	offerId: string,
): Promise<Interaction[]> {
	const records = await rows(
		client,
		"SELECT * FROM interactions WHERE member_id = $1 AND offer_id = $2 ORDER BY created_at",
		[memberId, offerId],
	);
	return records.map((record) => toInteraction(record));
}
