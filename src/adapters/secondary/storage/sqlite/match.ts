import type Database from "better-sqlite3";
import { LIKED_STATUSES } from "../../../../core/domain/match.js";
import type { MatchedOffer } from "../../../../core/ports/store.port.js";
import { toMatches } from "../shared/match-row.js";
import { placeholders } from "./batch.js";
import { SUMMARY_COLUMNS } from "./queue.js";

const LIKED = placeholders(LIKED_STATUSES.length);

/** One row per offer and other member who likes it. */
const MATCHES_SQL = `SELECT ${SUMMARY_COLUMNS},
	m.id AS other_id, m.name AS other_name, other.user_status AS other_status
	FROM decisions dec
	JOIN decisions other
		ON other.offer_id = dec.offer_id AND other.member_id <> dec.member_id
	JOIN members m ON m.id = other.member_id
	JOIN offers o ON o.id = dec.offer_id
	JOIN dwellings d ON d.id = o.dwelling_id
	WHERE dec.member_id = ?
		AND dec.user_status IN (${LIKED}) AND other.user_status IN (${LIKED})
	ORDER BY COALESCE((SELECT MAX(i.created_at) FROM interactions i
		WHERE i.offer_id = o.id AND i.action = 'favorited'), '') DESC,
		o.id, m.created_at, m.id`;

/** Lists the offers a member and at least one other member both like. */
export function listMatches(
	database: Database.Database,
	memberId: string,
): MatchedOffer[] {
	return toMatches(
		database
			.prepare(MATCHES_SQL)
			.all(memberId, ...LIKED_STATUSES, ...LIKED_STATUSES),
	);
}
