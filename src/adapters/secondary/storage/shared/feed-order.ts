import crypto from "node:crypto";

/** SQL function name used by the SQLite adapter for the stable feed order key. */
export const FEED_ORDER_SQL_FUNCTION = "feed_order_key";

/** Stable pseudo-random order key for one member's feed: md5(memberId:offerId). */
export function feedOrderKey(memberId: string, offerId: string): string {
	return crypto
		.createHash("md5")
		.update(`${memberId}:${offerId}`)
		.digest("hex");
}
