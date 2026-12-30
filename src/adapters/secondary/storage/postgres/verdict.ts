import type { Client } from "pg";
import type { Verdict } from "../../../../core/domain/verdict.js";
import type { ScanVerdict } from "../../../../core/ports/store.port.js";
import { toVerdict } from "../shared/verdict-row.js";
import { chunks, rows, valuesClause } from "./batch.js";
import type { TableDefinition } from "./migrate.js";

/** Verdicts table. Every filter's judgment on every offer, per run. */
export const verdictTable: TableDefinition = {
	table: "verdicts",
	dependsOn: ["offers"],
	statements: [
		`CREATE TABLE IF NOT EXISTS verdicts (
	run_id TEXT NOT NULL,
	offer_id TEXT NOT NULL REFERENCES offers(id),
	filter_id TEXT NOT NULL,
	outcome TEXT NOT NULL,
	reason TEXT NOT NULL DEFAULT ''
)`,
		`CREATE INDEX IF NOT EXISTS verdicts_offer_filter ON verdicts (offer_id, filter_id)`,
	],
};

const VERDICT_BATCH_ROWS = 100;

/** Appends filter verdicts for a run in batched inserts. */
export async function writeVerdicts(
	client: Client,
	runId: string,
	records: ScanVerdict[],
): Promise<void> {
	for (const batch of chunks(records, VERDICT_BATCH_ROWS)) {
		if (batch.length === 0) continue;
		const values = batch.flatMap(({ offerId, verdict }) => [
			runId,
			offerId,
			verdict.filterId,
			verdict.outcome,
			verdict.reason,
		]);
		await client.query(
			`INSERT INTO verdicts (run_id, offer_id, filter_id, outcome, reason)
			VALUES ${valuesClause(5, batch.length)}`,
			values,
		);
	}
}

/** Appends a filter's verdict for an offer in a run. */
export async function recordVerdict(
	client: Client,
	offerId: string,
	runId: string,
	verdict: Verdict,
): Promise<void> {
	return writeVerdicts(client, runId, [{ offerId, verdict }]);
}

/** Lists the verdicts recorded on an offer. */
export async function listVerdicts(
	client: Client,
	offerId: string,
): Promise<Verdict[]> {
	const records = await rows(
		client,
		"SELECT * FROM verdicts WHERE offer_id = $1 ORDER BY filter_id",
		[offerId],
	);
	return records.map((record) => toVerdict(record));
}
