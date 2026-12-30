import type { UserStatus } from "./decision.js";

/** The user statuses that count as wanting the offer. A viewing asked for or done keeps the like standing. */
export const LIKED_STATUSES = [
	"favorited",
	"viewing_requested",
	"visited",
] as const satisfies readonly UserStatus[];
