import type Database from "better-sqlite3";
import { z } from "zod";
import {
	MARKET_STATUSES,
	USER_STATUSES,
	type Decision,
} from "../../../../core/domain/decision.js";
import type {
	MemberOffer,
	OfferStatusQuery,
} from "../../../../core/ports/store.port.js";
import type { TableDefinition } from "./migrate.js";
import { chunks, placeholders } from "./batch.js";
import { toStoredOffer } from "./offer.js";
import { listVersionsForOffers } from "./offer-version.js";
import { CorruptRecordError, parseEnum } from "./record.js";

/** Decisions table. One member's durable standing on one offer. */
export const decisionTable: TableDefinition = {
	table: "decisions",
	dependsOn: ["members", "offers"],
	createTable: `
CREATE TABLE decisions (
	member_id TEXT NOT NULL REFERENCES members(id),
	offer_id TEXT NOT NULL REFERENCES offers(id),
	market_status TEXT,
	user_status TEXT NOT NULL,
	PRIMARY KEY (member_id, offer_id)
);`,
};

const DecisionRecordSchema = z.object({
	member_id: z.string(),
	offer_id: z.string(),
	market_status: z.string().nullable(),
	user_status: z.string(),
});

/** Decisions record DTO. */
export type DecisionRecord = z.infer<typeof DecisionRecordSchema>;

function toRecord(decision: Decision): DecisionRecord {
	return {
		member_id: decision.memberId,
		offer_id: decision.offerId,
		market_status: decision.marketStatus ?? null,
		user_status: decision.userStatus,
	};
}

function toDomain(record: unknown): Decision {
	const parsed = DecisionRecordSchema.safeParse(record);
	if (!parsed.success)
		throw new CorruptRecordError(
			"decisions",
			decisionKey(record),
			parsed.error.message,
		);
	const valid = parsed.data;
	const marketStatus =
		valid.market_status === null
			? undefined
			: parseEnum(
					"decisions",
					decisionKey(record),
					"market_status",
					valid.market_status,
					MARKET_STATUSES,
				);
	return {
		memberId: valid.member_id,
		offerId: valid.offer_id,
		userStatus: parseEnum(
			"decisions",
			decisionKey(record),
			"user_status",
			valid.user_status,
			USER_STATUSES,
		),
		...(marketStatus === undefined ? {} : { marketStatus }),
	};
}

function decisionKey(record: unknown): string {
	if (
		typeof record === "object" &&
		record !== null &&
		"member_id" in record &&
		"offer_id" in record
	) {
		const { member_id, offer_id } = record as Record<string, unknown>;
		return `${String(member_id)}:${String(offer_id)}`;
	}
	return "unknown";
}

/** Inserts a decision, or replaces its statuses. Synchronous core of saveDecision. */
export function writeDecision(
	database: Database.Database,
	decision: Decision,
): void {
	const record = toRecord(decision);
	database
		.prepare(
			`INSERT INTO decisions (member_id, offer_id, market_status, user_status)
			VALUES (?, ?, ?, ?)
			ON CONFLICT(member_id, offer_id) DO UPDATE SET
			market_status = excluded.market_status, user_status = excluded.user_status`,
		)
		.run(
			record.member_id,
			record.offer_id,
			record.market_status,
			record.user_status,
		);
}

/** Inserts a decision, or replaces its statuses. */
export async function saveDecision(
	database: Database.Database,
	decision: Decision,
): Promise<void> {
	writeDecision(database, decision);
}

/** Finds a member's decision on an offer. Null when unset. */
export function findDecision(
	database: Database.Database,
	memberId: string,
	offerId: string,
): Decision | null {
	const record: unknown = database
		.prepare("SELECT * FROM decisions WHERE member_id = ? AND offer_id = ?")
		.get(memberId, offerId);
	return record === undefined ? null : toDomain(record);
}

/** Finds a member's decisions for the given offers in one lookup. */
export async function findDecisions(
	database: Database.Database,
	memberId: string,
	offerIds: string[],
): Promise<Decision[]> {
	const decisions: Decision[] = [];
	for (const batch of chunks([...new Set(offerIds)], 500)) {
		if (batch.length === 0) continue;
		const records: unknown[] = database
			.prepare(
				`SELECT * FROM decisions WHERE member_id = ? AND offer_id IN (${placeholders(batch.length)})`,
			)
			.all(memberId, ...batch);
		decisions.push(...records.map((record) => toDomain(record)));
	}
	return decisions;
}

/** Lists a member's decisions, in offer id order. */
export function listDecisions(
	database: Database.Database,
	memberId: string,
): Decision[] {
	const records: unknown[] = database
		.prepare(
			"SELECT * FROM decisions WHERE member_id = ? ORDER BY offer_id",
		)
		.all(memberId);
	return records.map((record) => toDomain(record));
}

/** Lists every member's decision on one offer, in member id order. */
export function listDecisionsForOffer(
	database: Database.Database,
	offerId: string,
): Decision[] {
	const records: unknown[] = database
		.prepare(
			"SELECT * FROM decisions WHERE offer_id = ? ORDER BY member_id",
		)
		.all(offerId);
	return records.map((record) => toDomain(record));
}

/** Loads a member's offers matching the query's market status, newest first, in two queries. */
export async function listMemberOffers(
	database: Database.Database,
	memberId: string,
	query: OfferStatusQuery,
): Promise<MemberOffer[]> {
	const records: unknown[] = database
		.prepare(
			`SELECT o.id AS id, o.dwelling_id AS dwelling_id, o.provider AS provider,
			o.listing_id AS listing_id, o.url AS url, o.market AS market,
			o.price AS price, o.images AS images, o.description AS description,
			o.posted_at AS posted_at, o.fetched_at AS fetched_at,
			d.member_id AS member_id, d.offer_id AS offer_id,
			d.market_status AS market_status, d.user_status AS user_status
			FROM decisions d JOIN offers o ON o.id = d.offer_id
			WHERE d.member_id = ? AND d.market_status = ?
			ORDER BY o.fetched_at DESC, o.id LIMIT ?`,
		)
		.all(memberId, query.status, query.limit);
	const stored = records.map((record) => ({
		offer: toStoredOffer(record),
		decision: toDomain(record),
	}));
	const versions = listVersionsForOffers(
		database,
		stored.map(({ offer }) => offer.id),
	);
	return stored.map(({ offer, decision }) => ({
		offer: { ...offer, versions: versions.get(offer.id) ?? [] },
		decision,
	}));
}
