import type Database from "better-sqlite3";
import type { Analysis } from "../../../../core/domain/analysis.js";
import { toAnalysis, toAnalysisRecord } from "../shared/analysis-row.js";
import type { TableDefinition } from "./migrate.js";

/** Analyses table. Recorded judgments on offers, cheap or deep, append-only. */
export const analysisTable: TableDefinition = {
	table: "analyses",
	dependsOn: ["members", "offers"],
	createTable: `
CREATE TABLE analyses (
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
	confidence REAL,
	author TEXT NOT NULL,
	created_at TEXT NOT NULL
);`,
};

/** Appends an analysis. */
export async function recordAnalysis(
	database: Database.Database,
	analysis: Analysis,
): Promise<void> {
	const record = toAnalysisRecord(analysis);
	database
		.prepare(
			`INSERT INTO analyses (id, member_id, offer_id, tier, verdict, reason, pros, cons, price_assessment, red_flags, recommendation, confidence, author, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.run(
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
		);
}

/** Lists a member's analyses on an offer, in order. */
export function listAnalyses(
	database: Database.Database,
	memberId: string,
	offerId: string,
): Analysis[] {
	const records: unknown[] = database
		.prepare(
			"SELECT * FROM analyses WHERE member_id = ? AND offer_id = ? ORDER BY created_at",
		)
		.all(memberId, offerId);
	return records.map((record) => toAnalysis(record));
}
