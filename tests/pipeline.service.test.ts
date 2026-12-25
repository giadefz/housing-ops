import { describe, expect, it } from "vitest";
import { budgetFilter } from "../src/core/filters/budget.js";
import { bedroomsFilter } from "../src/core/filters/bedrooms.js";
import { locationFilter } from "../src/core/filters/location.js";
import { sizeFilter } from "../src/core/filters/size.js";
import { typeFilter } from "../src/core/filters/type.js";
import type { Dwelling } from "../src/core/domain/dwelling.js";
import type { Offer } from "../src/core/domain/offer.js";
import type { Profile } from "../src/core/schemas/profile.js";
import type { FilterInput } from "../src/core/ports/filter.port.js";
import { runFilters } from "../src/core/services/pipeline.service.js";

function dwelling(overrides: Partial<Dwelling> = {}): Dwelling {
	return {
		id: "dw",
		addressKey: "key",
		address: { freeText: "12 Main Street, Dublin 8" },
		rooms: { bedrooms: 2 },
		layout: "apartment",
		attributes: {},
		...overrides,
	};
}

function offer(overrides: Partial<Offer> = {}): Offer {
	return {
		id: "offer",
		dwellingId: "dw",
		provider: "fake",
		listingId: "l1",
		url: "https://example.invalid/l1",
		market: "rent",
		price: { amount: 2000, currency: "EUR", period: "month" },
		images: [],
		description: "",
		fetchedAt: "2026-10-04T00:00:00.000Z",
		versions: [],
		marketStatus: "seen",
		userStatus: "none",
		analyses: [],
		interactions: [],
		...overrides,
	};
}

function profile(overrides: Partial<Profile> = {}): Profile {
	return {
		market: "rent",
		country: "ie",
		budget: { max: 2200, currency: "EUR" },
		areas: ["Dublin 8"],
		gate: true,
		recheckHours: 48,
		...overrides,
	};
}

function input(overrides: Partial<FilterInput> = {}): FilterInput {
	return {
		offer: offer(),
		dwelling: dwelling(),
		profile: profile(),
		comparables: [],
		...overrides,
	};
}

describe("runFilters", () => {
	it("passes when no filter fails", () => {
		const run = runFilters(
			[{ filter: budgetFilter, missing: "fail" }],
			input(),
		);
		expect(run.passed).toBe(true);
		expect(run.verdicts).toEqual([
			{ filterId: "budget", outcome: "pass", reason: "" },
		]);
	});
	it("fails when a filter fails", () => {
		const pricey = input({
			offer: offer({
				price: { amount: 3000, currency: "EUR", period: "month" },
			}),
		});
		const run = runFilters(
			[{ filter: budgetFilter, missing: "fail" }],
			pricey,
		);
		expect(run.passed).toBe(false);
		expect(run.verdicts[0].outcome).toBe("fail");
	});
	it("converts a skip to a fail under missing:fail, keeps it under missing:skip", () => {
		const unknown = input({ dwelling: dwelling({ rooms: undefined }) });
		expect(
			runFilters([{ filter: bedroomsFilter, missing: "fail" }], unknown)
				.verdicts[0].outcome,
		).toBe("fail");
		expect(
			runFilters([{ filter: bedroomsFilter, missing: "skip" }], unknown)
				.verdicts[0].outcome,
		).toBe("skip");
	});
});

describe("built-in filters", () => {
	it("budget: passes within range, fails over and under", () => {
		expect(budgetFilter.evaluate(input())).toEqual({ outcome: "pass" });
		expect(
			budgetFilter.evaluate(
				input({
					offer: offer({
						price: {
							amount: 3000,
							currency: "EUR",
							period: "month",
						},
					}),
				}),
			).outcome,
		).toBe("fail");
		expect(
			budgetFilter.evaluate(
				input({
					profile: profile({
						budget: { max: 2200, min: 2100, currency: "EUR" },
					}),
				}),
			).outcome,
		).toBe("fail");
	});
	it("bedrooms: passes within range, skips when unknown", () => {
		expect(
			bedroomsFilter.evaluate(
				input({ profile: profile({ bedrooms: { min: 1, max: 3 } }) }),
			).outcome,
		).toBe("pass");
		expect(
			bedroomsFilter.evaluate(
				input({ dwelling: dwelling({ rooms: undefined }) }),
			).outcome,
		).toBe("skip");
	});
	it("location: a numbered area does not match a longer number", () => {
		const outcomes = ["Dublin 1", "Dublin 15", "Dublin 15, Dublin 1"].map(
			(district) =>
				locationFilter.evaluate(
					input({
						dwelling: dwelling({
							address: { freeText: `5 Main Street, ${district}` },
						}),
						profile: profile({ areas: ["Dublin 1"] }),
					}),
				).outcome,
		);
		expect(outcomes).toEqual(["pass", "fail", "pass"]);
	});
	it("location: passes on a matching area, fails otherwise", () => {
		expect(locationFilter.evaluate(input()).outcome).toBe("pass");
		expect(
			locationFilter.evaluate(
				input({ profile: profile({ areas: ["Cork"] }) }),
			).outcome,
		).toBe("fail");
	});
	it("location: matches an area whatever its accents", () => {
		const accented = dwelling({
			address: { freeText: "3 Marine Road, Dún Laoghaire, Co. Dublin" },
		});
		const plain = dwelling({
			address: { freeText: "3 Marine Road, Dun Laoghaire, Co. Dublin" },
		});
		for (const place of [accented, plain])
			for (const area of ["Dun Laoghaire", "Dún Laoghaire"])
				expect(
					locationFilter.evaluate(
						input({
							dwelling: place,
							profile: profile({ areas: [area] }),
						}),
					).outcome,
				).toBe("pass");
	});
	it("type: passes when the layout is allowed, fails otherwise", () => {
		expect(
			typeFilter.evaluate(
				input({ profile: profile({ layouts: ["apartment"] }) }),
			).outcome,
		).toBe("pass");
		expect(
			typeFilter.evaluate(
				input({ profile: profile({ layouts: ["house"] }) }),
			).outcome,
		).toBe("fail");
	});
	it("size: passes when large enough, skips when the size is unknown", () => {
		expect(
			sizeFilter.evaluate(
				input({
					dwelling: dwelling({ size: { value: 85, unit: "m2" } }),
					profile: profile({ minSizeM2: 60 }),
				}),
			).outcome,
		).toBe("pass");
		expect(
			sizeFilter.evaluate(input({ profile: profile({ minSizeM2: 60 }) }))
				.outcome,
		).toBe("skip");
	});
});
