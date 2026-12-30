import { expect, test } from "vitest";
import { TILE, tilesAround } from "./map";

const box = { width: 360, height: 240 };

test("the home stands inside a tile, at the centre of a box that is covered", () => {
	const tiles = tilesAround({ lat: 53.2822, lng: -6.4727 }, 15, box);
	const under = tiles.filter(
		(t) =>
			t.left <= 0 && t.left + TILE > 0 && t.top <= 0 && t.top + TILE > 0,
	);
	// Worked out apart, with the formula of the logarithm.
	expect(under.map((t) => t.src)).toEqual([
		"https://tile.openstreetmap.org/15/15794/10631.png",
	]);
	expect(Math.min(...tiles.map((t) => t.left))).toBeLessThanOrEqual(-180);
	expect(Math.max(...tiles.map((t) => t.left + TILE))).toBeGreaterThanOrEqual(
		180,
	);
	expect(Math.min(...tiles.map((t) => t.top))).toBeLessThanOrEqual(-120);
	expect(Math.max(...tiles.map((t) => t.top + TILE))).toBeGreaterThanOrEqual(
		120,
	);
});

test("at the edge of the world no tile is asked that does not exist", () => {
	for (const tile of tilesAround({ lat: 85, lng: 179.99 }, 2, box))
		expect(tile.src).toMatch(/\/2\/[0-3]\/[0-3]\.png$/);
});
