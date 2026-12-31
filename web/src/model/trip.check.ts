import { expect, test } from "vitest";
import { pixelOf, placeAt } from "./map";
import { readFound } from "./search";
import { bikeLabel, kmBetween, kmLabel, readBikeTrip } from "./trip";

const tallaght = { lat: 53.2822, lng: -6.4727 };
const spire = { lat: 53.3498, lng: -6.2603 };

test("the distance is the one in a straight line", () => {
	// One degree of latitude is 111.2 km.
	expect(kmBetween({ lat: 53, lng: -6 }, { lat: 54, lng: -6 })).toBeCloseTo(
		111.2,
		1,
	);
	expect(kmLabel(kmBetween(tallaght, spire))).toBe("16 km");
	expect(kmLabel(kmBetween(spire, spire))).toBe("0.0 km");
});

test("a dragged map gives the place that comes under the pin", () => {
	const [a, b] = [pixelOf(tallaght, 13), pixelOf(spire, 13)];
	const place = placeAt(tallaght, 13, { x: b.x - a.x, y: b.y - a.y });
	expect(place.lat).toBeCloseTo(spire.lat, 6);
	expect(place.lng).toBeCloseTo(spire.lng, 6);
});

test("the bike time is read from the server's answer", () => {
	const trip = readBikeTrip({
		code: "Ok",
		routes: [{ distance: 19086.7, duration: 5429.6 }],
		waypoints: [{ distance: 28 }, { distance: 0.5 }],
	});
	expect(trip && bikeLabel(trip)).toBe("1 h 30 min by bike");
});

test.each<[string, unknown]>([
	["an empty answer", null],
	["no road", { code: "NoRoute" }],
	["a cut answer", { code: "Ok", routes: [{}], waypoints: [] }],
	[
		"a road that ends in another country",
		{
			code: "Ok",
			routes: [{ distance: 2047008, duration: 348554 }],
			waypoints: [{ distance: 3 }, { distance: 1757537 }],
		},
	],
])("%s gives no bike time", (_name, answer) => {
	expect(readBikeTrip(answer)).toBeUndefined();
});

test("a house without a name takes its number and street", () => {
	const [house, ...rest] = readFound([
		{
			lat: "53.33",
			lon: "-6.24",
			name: "",
			display_name: "12, Baggot Street, Dublin",
		},
		{ display_name: "Nowhere" },
	]);
	expect(house?.place).toEqual({
		name: "12 Baggot Street",
		lat: 53.33,
		lng: -6.24,
	});
	expect(rest).toEqual([]);
});
