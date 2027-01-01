import { expect, it } from "vitest";
import { perM2OfArea, safeUrl } from "./format";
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
