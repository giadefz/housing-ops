import { describe, expect, it } from "vitest";
import type { Dwelling } from "../src/core/domain/dwelling.js";
import type { Offer } from "../src/core/domain/offer.js";
import type { SaleRecord } from "../src/core/domain/sale.js";
import {
	estimateSalePrice,
	type SaleSubject,
} from "../src/core/domain/sale-estimate.js";
import { estimateOfferSalePrice } from "../src/core/services/sale-estimate.service.js";
import type { MarketHistoryPort } from "../src/core/ports/market-history.port.js";
import { irelandPack } from "../src/countries/ie/pack.js";

const AS_OF = "2027-01-02T00:00:00.000Z";
const AREAS = ["Dublin 8", "Dublin"];

const subject: SaleSubject = {
	market: "buy",
	price: { amount: 450_000, currency: "EUR", period: "once" },
	size: { value: 100, unit: "m2" },
	rooms: { bedrooms: 3 },
	layout: "house",
	attributes: { ber: "B2" },
	address: { freeText: "1 Main Street, Dublin 8" },
};

function sale(
	id: string,
	amount: number,
	overrides: Partial<SaleRecord> = {},
): SaleRecord {
	return {
		id: `daft-sold:${id}`,
		source: "daft-sold",
		sourceId: id,
		market: "buy",
		price: { amount, currency: "EUR", period: "once" },
		soldAt: "2026-06-01",
		addressKey: `address-${id}`,
		areaKeys: AREAS,
		size: { value: 100, unit: "m2" },
		layout: "house",
		rooms: { bedrooms: 3, bathrooms: 2 },
		attributes: { ber: "B2" },
		fetchedAt: "2027-01-01T00:00:00.000Z",
		...overrides,
	};
}

/** Five sales at €4,000–€4,400/m²: median €4,200/m², quartiles €4,100 and €4,300. */
const SALES = [400_000, 410_000, 420_000, 430_000, 440_000].map(
	(amount, index) => sale(String(index), amount),
);

describe("sale price estimate", () => {
	it("values a home from median sold price per m², with a range and count", () => {
		expect(estimateSalePrice(subject, SALES, AREAS, AS_OF)).toEqual({
			amount: 420_000,
			low: 410_000,
			high: 430_000,
			currency: "EUR",
			confidence: "low",
			homes: 5,
			medianPerM2: 4200,
			areas: ["Dublin 8"],
			method: "median sold price per m² × size",
			asOf: AS_OF,
		});
	});

	it("widens from the district to the county when the district has too few", () => {
		const sales = [
			sale("a", 400_000),
			sale("b", 420_000),
			sale("c", 440_000, { areaKeys: ["Dublin"] }),
			sale("d", 450_000, { areaKeys: ["Dublin"] }),
			sale("e", 460_000, { areaKeys: ["Dublin"] }),
		];
		const estimate = estimateSalePrice(subject, sales, AREAS, AS_OF);
		expect(estimate).toMatchObject({
			homes: 5,
			areas: ["Dublin 8", "Dublin"],
		});
	});

	it("widens size and type only after the narrower stages fail", () => {
		const sales = [
			sale("a", 400_000),
			sale("b", 420_000),
			sale("c", 440_000),
			sale("d", 460_000, {
				size: { value: 120, unit: "m2" },
				layout: "apartment",
			}),
			sale("e", 500_000, {
				size: { value: 130, unit: "m2" },
				layout: "apartment",
			}),
		];
		const estimate = estimateSalePrice(subject, sales, AREAS, AS_OF);
		expect(estimate?.homes).toBe(5);
		expect(estimate?.areas).toEqual(["Dublin 8"]);
	});

	it("says nothing without a size, an area, or at least five comparable sales", () => {
		expect(
			estimateSalePrice(
				{ ...subject, size: undefined },
				SALES,
				AREAS,
				AS_OF,
			),
		).toBeUndefined();
		expect(estimateSalePrice(subject, SALES, [], AS_OF)).toBeUndefined();
		expect(
			estimateSalePrice(subject, SALES.slice(1), AREAS, AS_OF),
		).toBeUndefined();
	});

	it("keeps other markets, currencies, areas, and older sales apart", () => {
		const mixed = [
			...SALES.map((entry) => ({
				...entry,
				market: "rent" as const,
			})),
			...SALES.map((entry) => ({
				...entry,
				price: { ...entry.price, currency: "GBP" },
			})),
			...SALES.map((entry) => ({
				...entry,
				areaKeys: ["Cork"],
			})),
			...SALES.map((entry) => ({
				...entry,
				soldAt: "2020-01-01",
			})),
		];
		expect(estimateSalePrice(subject, mixed, AREAS, AS_OF)).toBeUndefined();
	});

	it("reports high confidence for many consistent sales", () => {
		const many = Array.from({ length: 12 }, (_, index) =>
			sale(String(index), 400_000 + index * 2_000),
		);
		expect(estimateSalePrice(subject, many, AREAS, AS_OF)?.confidence).toBe(
			"high",
		);
	});
});

describe("estimating an offer", () => {
	it("asks for recent sized sales in the offer's area hierarchy", async () => {
		const queries: unknown[] = [];
		const history: MarketHistoryPort = {
			async findSales(query) {
				queries.push(query);
				return SALES;
			},
		};
		const offer: Offer = {
			id: "offer-1",
			dwellingId: "dw-1",
			provider: "daft",
			listingId: "1",
			url: "https://example.invalid/1",
			market: "buy",
			price: { amount: 450_000, currency: "EUR", period: "once" },
			images: [],
			description: "",
			fetchedAt: "2027-01-01T00:00:00.000Z",
			versions: [],
		};
		const dwelling: Dwelling = {
			id: "dw-1",
			addressKey: "address",
			address: { freeText: "1 Main Street, Dublin 8" },
			size: { value: 100, unit: "m2" },
			rooms: { bedrooms: 3 },
			layout: "house",
			attributes: { ber: "B2" },
		};
		const estimate = await estimateOfferSalePrice({
			history,
			pack: irelandPack,
			clock: { now: () => AS_OF },
			offer,
			dwelling,
		});
		expect(estimate?.amount).toBe(420_000);
		expect(queries).toEqual([
			{
				market: "buy",
				currency: "EUR",
				period: "once",
				areaKeys: ["Dublin 8", "Dublin"],
				since: "2024-01-02T06:00:00.000Z",
				withSize: true,
				limit: 5000,
			},
		]);
	});

	it("does not estimate a rental or a home without a size", async () => {
		const history: MarketHistoryPort = {
			async findSales() {
				throw new Error("should not query");
			},
		};
		const baseOffer: Offer = {
			id: "offer-1",
			dwellingId: "dw-1",
			provider: "daft",
			listingId: "1",
			url: "https://example.invalid/1",
			market: "buy",
			price: { amount: 450_000, currency: "EUR", period: "once" },
			images: [],
			description: "",
			fetchedAt: "2027-01-01T00:00:00.000Z",
			versions: [],
		};
		const baseDwelling: Dwelling = {
			id: "dw-1",
			addressKey: "address",
			address: { freeText: "1 Main Street, Dublin 8" },
			size: { value: 100, unit: "m2" },
			rooms: { bedrooms: 3 },
			layout: "house",
			attributes: {},
		};
		expect(
			await estimateOfferSalePrice({
				history,
				pack: irelandPack,
				clock: { now: () => AS_OF },
				offer: {
					...baseOffer,
					market: "rent",
					price: { amount: 2500, currency: "EUR", period: "month" },
				},
				dwelling: baseDwelling,
			}),
		).toBeUndefined();
		expect(
			await estimateOfferSalePrice({
				history,
				pack: irelandPack,
				clock: { now: () => AS_OF },
				offer: baseOffer,
				dwelling: { ...baseDwelling, size: undefined },
			}),
		).toBeUndefined();
	});
});
