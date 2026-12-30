import { describe, expect, it } from "vitest";
import { agreement, deckOrder, engineAction, matchState } from "./rules";
import type { Choice } from "./types";

type Mine = Choice | undefined;

describe("matchState", () => {
	it.each<[string, Mine, Mine, boolean]>([
		["two likes", "like", "like", true],
		["a favourite counts as a yes", "favourite", "like", true],
		["one yes and one no", "like", "pass", false],
		["partner has not voted", "like", undefined, false],
		["two noes", "pass", "pass", false],
	])("%s", (_name, mine, theirs, expected) => {
		expect(matchState(mine, theirs)).toBe(expected);
	});
});

describe("engineAction", () => {
	it.each<[string, Mine, Mine, boolean, string | null]>([
		["two yeses", "like", "favourite", true, "favorited"],
		["two noes", "pass", "pass", true, "rejected"],
		["disagreement", "like", "pass", true, null],
		["partner vote missing", "like", undefined, true, null],
		["my vote missing", undefined, "like", true, null],
		["alone, my yes decides", "like", undefined, false, "favorited"],
		["alone, my no decides", "pass", undefined, false, "rejected"],
	])("%s", (_name, mine, theirs, joined, expected) => {
		expect(engineAction(mine, theirs, joined)).toBe(expected);
	});
});

const votes = (letters: string): Map<string, Choice> =>
	new Map(
		[...letters].flatMap((letter, i) => {
			if (letter === "-") return [];
			const choice: Choice =
				letter === "y" ? "like" : letter === "f" ? "favourite" : "pass";
			return [[`h${i}`, choice] as const];
		}),
	);

describe("agreement", () => {
	it.each<[string, string, string, number | null]>([
		["nothing under five homes in common", "yyyy", "yyyy", null],
		["homes voted by one side do not count", "yyyyy", "yyyy-", null],
		["five in common, four alike", "yynny", "yynnn", 80],
		["favourite and like are the same answer", "ffyyy", "yyfff", 100],
		["rounds to a whole number", "yyyyyn", "yyyyyy", 83],
	])("%s", (_name, mine, theirs, expected) => {
		expect(agreement(votes(mine), votes(theirs))).toBe(expected);
	});
});

describe("deckOrder", () => {
	const homes = [
		{ id: "old", postedAt: "2026-01-01" },
		{ id: "undated" },
		{ id: "new", postedAt: "2026-03-01" },
		{ id: "twin-b", postedAt: "2026-02-01" },
		{ id: "twin-a", postedAt: "2026-02-01" },
	];

	it.each<[string, string[], string[], string[]]>([
		[
			"newest first, ties by id, undated last",
			[],
			[],
			["new", "twin-a", "twin-b", "old", "undated"],
		],
		[
			"leaves out what I voted",
			["new", "old"],
			[],
			["twin-a", "twin-b", "undated"],
		],
		[
			"puts what my partner sent in front, in sending order",
			[],
			["undated", "old"],
			["undated", "old", "new", "twin-a", "twin-b"],
		],
		[
			"does not bring back a sent home I voted",
			["old"],
			["old"],
			["new", "twin-a", "twin-b", "undated"],
		],
	])("%s", (_name, voted, sent, expected) => {
		const mine = new Map(voted.map((id) => [id, "pass" as Choice]));
		expect(deckOrder(homes, mine, sent).map((h) => h.id)).toEqual(expected);
	});
});
