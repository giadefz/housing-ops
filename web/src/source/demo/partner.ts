import type { Choice } from "../../model/types";

// Sofia's mind is made up in advance, from a seed: the same demo every time.
const SEED = 2612;

/** She likes these whatever the seed says: the first card, and the one she sends. */
const SURE_LIKES = ["h01", "h09"];

/** The home she sends with a boost, and after how many of my votes. */
export const SENDS = { homeId: "h09", afterVotes: 2 };

export function hash(text: string): number {
	let h = 2166136261 ^ SEED;
	for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
	h ^= h >>> 15;
	h = Math.imul(h, 2246822519);
	return (h ^ (h >>> 13)) >>> 0;
}

/** About half already liked, a fifth already passed, the rest not seen yet. */
export function startingVotes(ids: readonly string[]): Map<string, Choice> {
	const others = ids
		.filter((id) => !SURE_LIKES.includes(id))
		.sort((a, b) => hash(a) - hash(b));
	const likes = Math.round(ids.length / 2) - SURE_LIKES.length;
	const passes = Math.round(ids.length / 5);
	const votes = new Map<string, Choice>(SURE_LIKES.map((id) => [id, "like"]));
	others.slice(0, likes).forEach((id, i) => {
		votes.set(id, i < 3 ? "favourite" : "like");
	});
	others.slice(likes, likes + passes).forEach((id) => votes.set(id, "pass"));
	return votes;
}

/** What she answers when she finally looks at a home she had not seen. */
export function decide(id: string): Choice {
	return hash(`look:${id}`) % 10 < 7 ? "like" : "pass";
}
