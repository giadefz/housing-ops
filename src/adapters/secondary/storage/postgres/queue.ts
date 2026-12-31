import type { Client } from "pg";
import type { QueueView } from "../../../../core/domain/queue.js";
import type {
	OfferSummary,
	QueueViewQuery,
} from "../../../../core/ports/store.port.js";
import { toSummary } from "../shared/queue-row.js";
import { countFrom, one, rows } from "./batch.js";

/** The columns `toSummary` reads, from offers `o`, dwellings `d`, and the member's decision `dec`. */
export const SUMMARY_COLUMNS = `o.id AS id, o.provider AS provider, o.price AS price,
	dec.market_status AS status, COALESCE(dec.user_status, 'none') AS user_status,
	o.fetched_at AS fetched_at,
	d.address AS address, d.size AS size, d.rooms AS rooms, d.layout AS layout`;

/** The to-evaluate view: feed entries not judged yet (a reaction is not a judgment). */
const TO_EVALUATE_SQL = `SELECT ${SUMMARY_COLUMNS}
	FROM feed f
	JOIN offers o ON o.id = f.offer_id
	JOIN dwellings d ON d.id = o.dwelling_id
	LEFT JOIN decisions dec
		ON dec.member_id = f.member_id AND dec.offer_id = f.offer_id
	WHERE f.member_id = $1 AND f.state = 'to-evaluate' AND dec.market_status IS NULL
	ORDER BY f.added_at DESC, md5(f.member_id || ':' || f.offer_id), f.offer_id LIMIT $2`;

/** A judged view: every decision in the requested market status. */
const JUDGED_SQL = `SELECT ${SUMMARY_COLUMNS}
	FROM decisions dec JOIN offers o ON o.id = dec.offer_id
	JOIN dwellings d ON d.id = o.dwelling_id
	WHERE dec.member_id = $1 AND dec.market_status = $2
	ORDER BY o.fetched_at, o.id LIMIT $3`;

/** Lists one page of a member's queue view. */
export async function listQueue(
	client: Client,
	memberId: string,
	query: QueueViewQuery,
): Promise<OfferSummary[]> {
	const records =
		query.view === "to-evaluate"
			? await rows(client, TO_EVALUATE_SQL, [memberId, query.limit])
			: await rows(client, JUDGED_SQL, [
					memberId,
					query.view,
					query.limit,
				]);
	return records.map((record) => toSummary(record));
}

/** Counts a member's offers in one queue view. */
export async function countQueue(
	client: Client,
	memberId: string,
	view: QueueView,
): Promise<number> {
	const record =
		view === "to-evaluate"
			? await one(
					client,
					`SELECT COUNT(*)::int AS count FROM feed f
					LEFT JOIN decisions dec
						ON dec.member_id = f.member_id AND dec.offer_id = f.offer_id
					WHERE f.member_id = $1 AND f.state = 'to-evaluate' AND dec.market_status IS NULL`,
					[memberId],
				)
			: await one(
					client,
					"SELECT COUNT(*)::int AS count FROM decisions WHERE member_id = $1 AND market_status = $2",
					[memberId, view],
				);
	return countFrom(record);
}
