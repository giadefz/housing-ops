import type { Client } from "pg";
import type { Analysis } from "../../../../core/domain/analysis.js";
import { toAnalysis, toAnalysisRecord } from "../shared/analysis-row.js";
import { rows } from "./batch.js";
import type { TableDefinition } from "./migrate.js";

/** Analyses table. Recorded judgments on offers, cheap or deep, append-only. */
export const analysisTable: TableDefinition = {
	table: "analyses",
	dependsOn: ["members", "offers"],
	statements: [
		`CREATE TABLE IF NOT EXISTS analyses (
	id TEXT PRIMARY KEY,
	member_id TEXT NOT NULL REFERENCES members(id),
	offer_id TEXT NOT NULL REFERENCES offers(id),
	tier TEXT NOT NULL,
	verdict TEXT NOT NULL,
	reason TEXT NOT NULL DEFAULT '',
	pros TEXT NOT NULL,
	cons TEXT NOT NULL,
	price_assessment TEXT,
	red_flags TEXT,
	recommendation TEXT,
	confidence DOUBLE PRECISION,
	author TEXT NOT NULL,
	created_at TEXT NOT NULL
)`,
		`CREATE INDEX IF NOT EXISTS analyses_member_offer ON analyses (member_id, offer_id, created_at)`,
	],
};

/** Appends an analysis. */
export async function recordAnalysis(
	client: Client,
	analysis: Analysis,
): Promise<void> {
	const record = toAnalysisRecord(analysis);
	await client.query(
		`INSERT INTO analyses (id, member_id, offer_id, tier, verdict, reason, pros, cons, price_assessment, red_flags, recommendation, confidence, author, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
		[
			record.id,
			record.member_id,
			record.offer_id,
			record.tier,
			record.verdict,
			record.reason,
			record.pros,
			record.cons,
			record.price_assessment,
			record.red_flags,
			record.recommendation,
			record.confidence,
			record.author,
			record.created_at,
		],
	);
}

/** Lists a member's analyses on an offer, in order. */
export async function listAnalyses(
	client: Client,
	memberId: string,
	offerId: string,
): Promise<Analysis[]> {
	const records = await rows(
		client,
		"SELECT * FROM analyses WHERE member_id = $1 AND offer_id = $2 ORDER BY created_at",
		[memberId, offerId],
	);
	return records.map((record) => toAnalysis(record));
}
