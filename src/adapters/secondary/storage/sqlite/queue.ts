import type Database from "better-sqlite3";
import type { QueueView } from "../../../../core/domain/queue.js";
import type {
	OfferSummary,
	QueueViewQuery,
} from "../../../../core/ports/store.port.js";
import { toSummary } from "../shared/queue-row.js";

export { toSummary };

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
	WHERE f.member_id = ? AND f.state = 'to-evaluate' AND dec.market_status IS NULL
	ORDER BY f.added_at DESC, feed_order_key(f.member_id, f.offer_id), f.offer_id LIMIT ?`;

/** A judged view: every decision in the requested market status. */
const JUDGED_SQL = `SELECT ${SUMMARY_COLUMNS}
	FROM decisions dec JOIN offers o ON o.id = dec.offer_id
	JOIN dwellings d ON d.id = o.dwelling_id
	WHERE dec.member_id = ? AND dec.market_status = ?
	ORDER BY o.fetched_at, o.id LIMIT ?`;

/** Lists one page of a member's queue view. */
export function listQueue(
	database: Database.Database,
	memberId: string,
	query: QueueViewQuery,
): OfferSummary[] {
	const records: unknown[] =
		query.view === "to-evaluate"
			? database.prepare(TO_EVALUATE_SQL).all(memberId, query.limit)
			: database
					.prepare(JUDGED_SQL)
					.all(memberId, query.view, query.limit);
	return records.map((record) => toSummary(record));
}

/** Counts a member's offers in one queue view. */
export function countQueue(
	database: Database.Database,
	memberId: string,
	view: QueueView,
): number {
	const record: unknown =
		view === "to-evaluate"
			? database
					.prepare(
						`SELECT COUNT(*) AS count FROM feed f
						LEFT JOIN decisions dec
							ON dec.member_id = f.member_id AND dec.offer_id = f.offer_id
						WHERE f.member_id = ? AND f.state = 'to-evaluate' AND dec.market_status IS NULL`,
					)
					.get(memberId)
			: database
					.prepare(
						"SELECT COUNT(*) AS count FROM decisions WHERE member_id = ? AND market_status = ?",
					)
					.get(memberId, view);
	return countOf(record);
}

function countOf(record: unknown): number {
	if (
		typeof record === "object" &&
		record !== null &&
		"count" in record &&
		typeof record.count === "number"
	) {
		return record.count;
	}
	return 0;
}
