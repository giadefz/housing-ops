import type { Choice } from "./types";

export type EngineAction = "favorited" | "rejected";

/** Below this many homes voted by both, a percentage of agreement means nothing. */
export const MIN_SHARED = 5;

export function isYes(choice: Choice | undefined): boolean {
	return choice === "like" || choice === "favourite";
}

/** There is a match when both current votes are positive. */
export function matchState(mine?: Choice, theirs?: Choice): boolean {
	return isYes(mine) && isYes(theirs);
}

/** What the search engine should be told about a home, if anything. */
export function engineAction(
	mine: Choice | undefined,
	theirs: Choice | undefined,
	partnerJoined: boolean,
): EngineAction | null {
	if (!mine) return null;
	if (partnerJoined && (!theirs || isYes(mine) !== isYes(theirs)))
		return null;
	return isYes(mine) ? "favorited" : "rejected";
}

/** Share of the homes voted by both that got the same answer, as a whole percentage. */
export function agreement(
	mine: ReadonlyMap<string, Choice>,
	theirs: ReadonlyMap<string, Choice>,
): number | null {
	let shared = 0;
	let same = 0;
	for (const [id, choice] of mine) {
		const other = theirs.get(id);
		if (!other) continue;
		shared += 1;
		if (isYes(choice) === isYes(other)) same += 1;
	}
	return shared < MIN_SHARED ? null : Math.round((same / shared) * 100);
}

/** Homes I have not voted on: first those my partner sent me, in sending order, then the newest. */
export function deckOrder<T extends { id: string; postedAt?: string }>(
	homes: readonly T[],
	mine: ReadonlyMap<string, Choice>,
	sentToMe: readonly string[],
): T[] {
	const rank = (home: T): number => {
		const index = sentToMe.indexOf(home.id);
		return index === -1 ? sentToMe.length : index;
	};
	return homes
		.filter((home) => !mine.has(home.id))
		.sort(
			(a, b) =>
				rank(a) - rank(b) ||
				(b.postedAt ?? "").localeCompare(a.postedAt ?? "") ||
				a.id.localeCompare(b.id),
		);
}
