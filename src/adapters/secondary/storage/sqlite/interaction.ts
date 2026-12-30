import type Database from "better-sqlite3";
import type { Interaction } from "../../../../core/domain/analysis.js";
import {
	toInteraction,
	toInteractionRecord,
} from "../shared/interaction-row.js";
import type { TableDefinition } from "./migrate.js";

/** Interactions table. Recorded user reactions on offers, append-only. */
export const interactionTable: TableDefinition = {
	table: "interactions",
	dependsOn: ["members", "offers"],
	createTable: `
CREATE TABLE interactions (
	id TEXT PRIMARY KEY,
	member_id TEXT NOT NULL REFERENCES members(id),
	offer_id TEXT NOT NULL REFERENCES offers(id),
	action TEXT NOT NULL,
	reason TEXT,
	created_at TEXT NOT NULL
);`,
};

/** Appends an interaction. */
export async function recordInteraction(
	database: Database.Database,
	interaction: Interaction,
): Promise<void> {
	const record = toInteractionRecord(interaction);
	database
		.prepare(
			"INSERT INTO interactions (id, member_id, offer_id, action, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)",
		)
		.run(
			record.id,
			record.member_id,
			record.offer_id,
			record.action,
			record.reason,
			record.created_at,
		);
}

/** Lists a member's interactions on an offer, in order. */
export function listInteractions(
	database: Database.Database,
	memberId: string,
	offerId: string,
): Interaction[] {
	const records: unknown[] = database
		.prepare(
			"SELECT * FROM interactions WHERE member_id = ? AND offer_id = ? ORDER BY created_at",
		)
		.all(memberId, offerId);
	return records.map((record) => toInteraction(record));
}
