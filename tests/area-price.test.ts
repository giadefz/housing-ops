import { describe, expect, it } from "vitest";
import {
	areaMedians,
	compareWithArea,
	type PricedHome,
} from "../src/core/domain/area-price.js";
import type { CountryPack } from "../src/core/domain/country-pack.js";
import { irelandPack } from "../src/countries/ie/pack.js";

const home = (
	id: number,
	amount: number,
	more: Partial<PricedHome> = {},
): PricedHome => ({
	dwellingId: `dw-${id}`,
	market: "buy",
	price: { amount, currency: "EUR", period: "once" },
	size: { value: 100, unit: "m2" },
	address: { freeText: `${id} Main Street, Dublin 8`, locality: "Dublin" },
	attributes: {},
	...more,
});

/** 3,000 to 5,000 per square meter, 4,000 in the middle. */
const AREA = [300_000, 350_000, 400_000, 450_000, 500_000].map((amount, id) =>
	home(id, amount),
);
const compare = (
	one: PricedHome,
	all: PricedHome[] = AREA,
	pack: CountryPack = irelandPack,
) => compareWithArea(one, areaMedians(all, pack), pack);

describe("the price of a home against its area", () => {
	it("is high, usual or low per square meter, whatever the unit of the size", () => {
		expect(compare(home(9, 500_000))).toEqual({
			area: "Dublin 8",
			perM2: 5000,
			areaPerM2: 4000,
			homes: 5,
			level: "high",
		});
		expect(compare(home(9, 420_000))?.level).toBe("usual");
		expect(compare(home(9, 300_000))?.level).toBe("low");
		const feet = home(9, 400_000, {
			size: { value: 1076.4, unit: "sqft" },
		});
		expect(compare(feet)?.perM2).toBeCloseTo(4000, 0);
	});

	it("says nothing without a size, or where too few homes are known", () => {
		expect(compare(home(9, 400_000, { size: undefined }))).toBeUndefined();
		expect(compare(home(9, 400_000), AREA.slice(1))).toBeUndefined();
	});

	it("keeps rents, other currencies and other areas apart, and counts a home once", () => {
		const rent = home(9, 2000, {
			market: "rent",
			price: { amount: 2000, currency: "EUR", period: "month" },
		});
		expect(compare(rent)).toBeUndefined();
		const pounds = { amount: 400_000, currency: "GBP", period: "once" };
		expect(
			compare(home(9, 0, { price: pounds as PricedHome["price"] })),
		).toBeUndefined();
		const twice = [...AREA.slice(1), home(4, 480_000)];
		expect(compare(home(9, 400_000), twice)).toBeUndefined();
	});

	it("knows the districts of Dublin, and elsewhere uses the locality in any country", () => {
		const eircode = home(9, 400_000, {
			address: { freeText: "9 Main Street" },
			attributes: { eircode: "D08 XY12" },
		});
		expect(compare(eircode)?.area).toBe("Dublin 8");
		const elsewhere = { ...irelandPack, area: undefined };
		expect(compare(home(9, 400_000), AREA, elsewhere)?.area).toBe("Dublin");
	});
});
