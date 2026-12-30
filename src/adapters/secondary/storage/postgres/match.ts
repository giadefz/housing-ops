import type { Client } from "pg";
import { LIKED_STATUSES } from "../../../../core/domain/match.js";
import type { MatchedOffer } from "../../../../core/ports/store.port.js";
import { toMatches } from "../shared/match-row.js";
import { rows } from "./batch.js";
import { SUMMARY_COLUMNS } from "./queue.js";

/** One row per offer and other member who likes it. */
const MATCHES_SQL = `SELECT ${SUMMARY_COLUMNS},
	m.id AS other_id, m.name AS other_name, other.user_status AS other_status
	FROM decisions dec
	JOIN decisions other
		ON other.offer_id = dec.offer_id AND other.member_id <> dec.member_id
	JOIN members m ON m.id = other.member_id
	JOIN offers o ON o.id = dec.offer_id
	JOIN dwellings d ON d.id = o.dwelling_id
	WHERE dec.member_id = $1
		AND dec.user_status = ANY($2::text[])
		AND other.user_status = ANY($2::text[])
	ORDER BY COALESCE((SELECT MAX(i.created_at) FROM interactions i
		WHERE i.offer_id = o.id AND i.action = 'favorited'), '') DESC,
		o.id, m.created_at, m.id`;

/** Lists the offers a member and at least one other member both like. */
export async function listMatches(
	client: Client,
	memberId: string,
): Promise<MatchedOffer[]> {
	return toMatches(
		await rows(client, MATCHES_SQL, [memberId, LIKED_STATUSES]),
	);
}
