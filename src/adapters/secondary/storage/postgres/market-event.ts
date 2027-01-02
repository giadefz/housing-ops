import crypto from "node:crypto";
import type { Client } from "pg";
import type { MarketOutcomeCommand } from "../../../../core/ports/store.port.js";
import { writeDecision } from "./decision.js";
import type { TableDefinition } from "./migrate.js";
import { inTransaction, writeOffer } from "./offer.js";

/** Market events table. Let/sold/gone observations, append-only. */
export const marketEventTable: TableDefinition = {
	table: "market_events",
	dependsOn: ["offers"],
	statements: [
		`CREATE TABLE IF NOT EXISTS market_events (
	id TEXT PRIMARY KEY,
	offer_id TEXT NOT NULL REFERENCES offers(id),
	outcome TEXT NOT NULL,
	observed_at TEXT NOT NULL,
	run_id TEXT
)`,
	],
};

/** Closes an offer and every member's decision on it, appending the market event in one transaction. */
export async function recordMarketOutcome(
	client: Client,
	command: MarketOutcomeCommand,
): Promise<void> {
	const { offer, decisions, event } = command;
	await inTransaction(client, async () => {
		await writeOffer(client, offer);
		for (const decision of decisions) await writeDecision(client, decision);
		await client.query(
			"INSERT INTO market_events (id, offer_id, outcome, observed_at, run_id) VALUES ($1, $2, $3, $4, $5)",
			[
				crypto.randomUUID(),
				offer.id,
				event.outcome,
				event.observedAt,
				event.runId ?? null,
			],
		);
	});
}

export async function hasMarketOutcome(
	client: Client,
	offerId: string,
): Promise<boolean> {
	const result = await client.query(
		"SELECT 1 FROM market_events WHERE offer_id = $1 LIMIT 1",
		[offerId],
	);
	return result.rows.length > 0;
}
