import { expect, it } from "vitest";
import { dateLabel, factsOf, perM2OfArea, safeUrl } from "./format";
import type { Home } from "./types";

it.each<[string, string, boolean]>([
	["https passes", "https://example.com/a", true],
	["http passes", "http://example.com/a", true],
	["script links are refused", "javascript:alert(1)", false],
	["data links are refused", "data:text/html,<p>x", false],
	["relative text is refused", "/listings/1", false],
])("%s", (_name, url, allowed) => {
	expect(safeUrl(url) !== undefined).toBe(allowed);
});

it.each<["low" | "usual" | "high", number, string]>([
	["high", 5000, "€5,000/m² ↑ 25%"],
	["low", 3000, "€3,000/m² ↓ 25%"],
	["usual", 4100, "€4,100/m²"],
])(
	"a %s price per m² says how far it is from its area",
	(level, perM2, text) => {
		const home = {
			price: { amount: perM2 * 100, currency: "EUR", period: "once" },
			sizeM2: 100,
			areaPrice: {
				area: "Dublin 8",
				perM2,
				areaPerM2: 4000,
				homes: 9,
				level,
			},
		} as Home;
		expect(perM2OfArea(home)).toBe(text);
	},
);

it("shows the Daft listing date and calls the first fetch first fetched", () => {
	const home = {
		price: { amount: 400000, currency: "EUR", period: "once" },
		postedAt: "2026-12-29T17:18:07.312Z",
		firstSeen: "2027-01-01T15:30:27.443Z",
		lastSeen: "2027-01-01T19:31:19.633Z",
	} as Home;
	const facts = factsOf(home);
	expect(facts).toContainEqual(["Listed", dateLabel(home.postedAt!)]);
	expect(facts).toContainEqual(["First fetched", dateLabel(home.firstSeen!)]);
	expect(facts.some(([name]) => name === "First seen")).toBe(false);
});
