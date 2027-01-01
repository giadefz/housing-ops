import type { Client } from "pg";
import type {
	DigestData,
	FeatureCount,
	OfferSummary,
} from "../../../../core/ports/store.port.js";
import { toSummary } from "../shared/queue-row.js";
import { LIKED_STATUSES } from "../../../../core/domain/match.js";
import { one, rows } from "./batch.js";

const LIKED = LIKED_STATUSES.map((status) => `'${status}'`).join(", ");
const FAVORITED = `(SELECT offer_id FROM decisions WHERE member_id = $1 AND user_status IN (${LIKED}))`;

/** Gathers every aggregate the profile digest needs, at call time. */
export async function loadDigest(
	client: Client,
	memberId: string,
): Promise<DigestData> {
	return {
		favorited: await favoritedSummaries(client, memberId),
		starredIds: (
			await rows(
				client,
				`SELECT s.offer_id AS id FROM interactions s
			WHERE s.member_id = $1 AND s.action = 'starred' AND NOT EXISTS (
				SELECT 1 FROM interactions l WHERE l.member_id = s.member_id
					AND l.offer_id = s.offer_id AND l.action = 'favorited'
					AND l.created_at > s.created_at)`,
				[memberId],
			)
		).map((row) => String((row as { id: unknown }).id)),
		rejectedCount: await countInteractions(client, memberId, "rejected"),
		rejectedReasons: await featureCounts(
			client,
			`SELECT reason AS value, COUNT(*)::int AS n FROM interactions
			WHERE member_id = $1 AND action = 'rejected' AND reason IS NOT NULL
			GROUP BY reason ORDER BY n DESC`,
			memberId,
		),
		allPrices: await priceAmounts(client, memberId),
		offerCount: await countScalar(
			client,
			"SELECT COUNT(*)::int AS n FROM decisions WHERE member_id = $1",
			memberId,
		),
		viewedCount: await countInteractions(client, memberId, "viewed"),
		layouts: await featureCounts(
			client,
			featureQuery("d.layout"),
			memberId,
		),
		bedrooms: await featureCounts(
			client,
			featureQuery("(d.rooms::jsonb)->>'bedrooms'"),
			memberId,
		),
		ber: await featureCounts(
			client,
			featureQuery("(d.attributes::jsonb)->>'ber'"),
			memberId,
		),
	};
}

async function favoritedSummaries(
	client: Client,
	memberId: string,
): Promise<OfferSummary[]> {
	const records = await rows(
		client,
		`SELECT o.id AS id, o.provider AS provider, o.price AS price, dec.market_status AS status,
		dec.user_status AS user_status, o.fetched_at AS fetched_at,
		d.address AS address, d.size AS size, d.rooms AS rooms, d.layout AS layout
		FROM decisions dec JOIN offers o ON o.id = dec.offer_id
		JOIN dwellings d ON d.id = o.dwelling_id
		WHERE dec.member_id = $1 AND o.id IN ${FAVORITED}
		ORDER BY COALESCE((SELECT MAX(i.created_at) FROM interactions i
			WHERE i.offer_id = o.id AND i.member_id = dec.member_id
				AND i.action IN ('favorited', 'starred')), '') DESC, o.fetched_at DESC, o.id`,
		[memberId],
	);
	return records.map((record) => toSummary(record));
}

function featureQuery(expression: string): string {
	return `SELECT ${expression} AS value, COUNT(*)::int AS n
		FROM offers o JOIN dwellings d ON d.id = o.dwelling_id
		WHERE o.id IN ${FAVORITED} AND ${expression} IS NOT NULL
		GROUP BY value ORDER BY n DESC`;
}

async function featureCounts(
	client: Client,
	sql: string,
	memberId: string,
): Promise<FeatureCount[]> {
	const records = await rows(client, sql, [memberId]);
	return records.flatMap((record) => {
		if (
			record.value === null ||
			record.value === undefined ||
			typeof record.n !== "number"
		) {
			return [];
		}
		return [{ value: String(record.value), count: record.n }];
	});
}

async function countInteractions(
	client: Client,
	memberId: string,
	action: string,
): Promise<number> {
	return countScalar(
		client,
		"SELECT COUNT(*)::int AS n FROM interactions WHERE member_id = $1 AND action = $2",
		memberId,
		action,
	);
}

async function countScalar(
	client: Client,
	sql: string,
	...values: unknown[]
): Promise<number> {
	const record = await one(client, sql, values);
	if (typeof record === "object" && record !== null && "n" in record) {
		if (typeof record.n === "number") return record.n;
		if (typeof record.n === "string") return Number(record.n);
	}
	return 0;
}

async function priceAmounts(
	client: Client,
	memberId: string,
): Promise<number[]> {
	const records = await rows(
		client,
		"SELECT o.price AS price FROM offers o JOIN decisions d ON d.offer_id = o.id WHERE d.member_id = $1",
		[memberId],
	);
	return records.flatMap((record) => {
		const amount = amountFrom(record);
		return amount === null ? [] : [amount];
	});
}

function amountFrom(record: unknown): number | null {
	if (
		typeof record !== "object" ||
		record === null ||
		!("price" in record) ||
		typeof record.price !== "string"
	) {
		return null;
	}
	try {
		const parsed = JSON.parse(record.price) as { amount?: unknown };
		return typeof parsed.amount === "number" ? parsed.amount : null;
	} catch {
		return null;
	}
}
