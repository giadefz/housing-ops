import type { MatchesResult } from "../ports/application.port.js";
import type { OfferStorePort } from "../ports/store.port.js";

/** One request for the offers a member and somebody else both like. */
export interface MatchesRequest {
	store: OfferStorePort;
	memberId: string;
}

/** Lists a member's matches, newest first. Derived from decisions, so a changed mind ends the match. */
export async function listMatches(
	request: MatchesRequest,
): Promise<MatchesResult> {
	return { matches: await request.store.listMatches(request.memberId) };
}
