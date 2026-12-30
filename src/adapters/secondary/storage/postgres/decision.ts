import type { Client } from "pg";
import type { Decision } from "../../../../core/domain/decision.js";
import type {
	MemberOffer,
	OfferStatusQuery,
} from "../../../../core/ports/store.port.js";
import { toDecision, toDecisionRecord } from "../shared/decision-row.js";
import { one, rows, unique } from "./batch.js";
import type { TableDefinition } from "./migrate.js";
import { toStoredOffer } from "../shared/offer-row.js";
import { listVersionsForOffers } from "./offer-version.js";

/** Decisions table. One member's durable standing on one offer. */
export const decisionTable: TableDefinition = {
	table: "decisions",
	dependsOn: ["members", "offers"],
	statements: [
		`CREATE TABLE IF NOT EXISTS decisions (
	member_id TEXT NOT NULL REFERENCES members(id),
	offer_id TEXT NOT NULL REFERENCES offers(id),
	market_status TEXT,
	user_status TEXT NOT NULL,
	PRIMARY KEY (member_id, offer_id)
)`,
		`CREATE INDEX IF NOT EXISTS decisions_offer_member ON decisions (offer_id, member_id)`,
		`CREATE INDEX IF NOT EXISTS decisions_member_status ON decisions (member_id, market_status)`,
	],
};

/** Inserts a decision, or replaces its statuses. */
export async function writeDecision(
	client: Client,
	decision: Decision,
): Promise<void> {
	const record = toDecisionRecord(decision);
	await client.query(
		`INSERT INTO decisions (member_id, offer_id, market_status, user_status)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (member_id, offer_id) DO UPDATE SET
		market_status = EXCLUDED.market_status, user_status = EXCLUDED.user_status`,
		[
			record.member_id,
			record.offer_id,
			record.market_status,
			record.user_status,
		],
	);
}

/** Inserts a decision, or replaces its statuses. */
export async function saveDecision(
	client: Client,
	decision: Decision,
): Promise<void> {
	return writeDecision(client, decision);
}

/** Finds a member's decision on an offer. Null when unset. */
export async function findDecision(
	client: Client,
	memberId: string,
	offerId: string,
): Promise<Decision | null> {
	const record = await one(
		client,
		"SELECT * FROM decisions WHERE member_id = $1 AND offer_id = $2",
		[memberId, offerId],
	);
	return record === undefined ? null : toDecision(record);
}

/** Finds a member's decisions for the given offers in one lookup. */
export async function findDecisions(
	client: Client,
	memberId: string,
	offerIds: string[],
): Promise<Decision[]> {
	const ids = unique(offerIds);
	if (ids.length === 0) return [];
	const records = await rows(
		client,
		`SELECT * FROM decisions WHERE member_id = $1 AND offer_id = ANY($2::text[])`,
		[memberId, ids],
	);
	return records.map((record) => toDecision(record));
}

/** Lists every member's decision on one offer, in member id order. */
export async function listDecisionsForOffer(
	client: Client,
	offerId: string,
): Promise<Decision[]> {
	const records = await rows(
		client,
		"SELECT * FROM decisions WHERE offer_id = $1 ORDER BY member_id",
		[offerId],
	);
	return records.map((record) => toDecision(record));
}

/** Loads a member's offers matching the query's market status, newest first. */
export async function listMemberOffers(
	client: Client,
	memberId: string,
	query: OfferStatusQuery,
): Promise<MemberOffer[]> {
	const records = await rows(
		client,
		`SELECT o.id AS id, o.dwelling_id AS dwelling_id, o.provider AS provider,
		o.listing_id AS listing_id, o.url AS url, o.market AS market,
		o.price AS price, o.images AS images, o.description AS description,
		o.posted_at AS posted_at, o.fetched_at AS fetched_at,
		d.member_id AS member_id, d.offer_id AS offer_id,
		d.market_status AS market_status, d.user_status AS user_status
		FROM decisions d JOIN offers o ON o.id = d.offer_id
		WHERE d.member_id = $1 AND d.market_status = $2
		ORDER BY o.fetched_at DESC, o.id LIMIT $3`,
		[memberId, query.status, query.limit],
	);
	const stored = records.map((record) => ({
		offer: toStoredOffer(record),
		decision: toDecision(record),
	}));
	const versions = await listVersionsForOffers(
		client,
		stored.map(({ offer }) => offer.id),
	);
	return stored.map(({ offer, decision }) => ({
		offer: { ...offer, versions: versions.get(offer.id) ?? [] },
		decision,
	}));
}
