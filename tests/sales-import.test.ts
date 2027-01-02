import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { writeInstance } from "../src/adapters/secondary/instance.js";
import {
	closeStore,
	createSqliteStore,
	openStore,
} from "../src/adapters/secondary/storage/sqlite/store.js";
import { createApplication } from "../src/bundled.js";
import { DEFAULT_MEMBER_ID } from "../src/core/domain/member.js";
import type { SaleInput } from "../src/core/schemas/sales.js";
import { importSales } from "../src/core/services/sales.service.js";
import { irelandPack } from "../src/countries/ie/pack.js";

let cleanups: Array<() => void> = [];
afterEach(() => {
	for (const cleanup of cleanups) cleanup();
	cleanups = [];
});

function testStore(): {
	root: string;
	database: Database.Database;
	store: ReturnType<typeof createSqliteStore>;
} {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "housing-ops-"));
	fs.mkdirSync(path.join(root, "data"), { recursive: true });
	const database = openStore(path.join(root, "data", "housing.db"));
	cleanups.push(() => {
		closeStore(database);
		fs.rmSync(root, { recursive: true, force: true });
	});
	return { root, database, store: createSqliteStore(database) };
}

const clock = { now: () => "2027-01-02T00:00:00.000Z" };

function daftSale(overrides: Partial<SaleInput> = {}): SaleInput {
	return {
		source: "daft-sold",
		sourceId: "daft-1",
		market: "buy",
		price: { amount: 420_000, currency: "EUR", period: "once" },
		soldAt: "2026-06-01",
		address: { freeText: "1 Main Street, Dublin 8" },
		size: { value: 100, unit: "m2" },
		layout: "house",
		rooms: { bedrooms: 3, bathrooms: 2 },
		attributes: { ber: "B2" },
		fetchedAt: "2027-01-01T00:00:00.000Z",
		...overrides,
	};
}

function pprSale(overrides: Partial<SaleInput> = {}): SaleInput {
	return {
		source: "ppr",
		sourceId: "ppr-1",
		market: "buy",
		price: { amount: 300_000, currency: "EUR", period: "once" },
		soldAt: "2026-05-01",
		address: { freeText: "2 Rosewood, Cork City", region: "Cork" },
		layout: "other",
		attributes: {},
		fetchedAt: "2027-01-01T00:00:00.000Z",
		...overrides,
	};
}

describe("sales import and search", () => {
	it("normalizes address and area keys through the country pack and stores them", async () => {
		const { store } = testStore();
		const result = await importSales({
			store,
			pack: irelandPack,
			clock,
			sales: [daftSale(), pprSale()],
		});
		expect(result).toEqual({ imported: 2, total: 2 });
		const sales = await store.findSales({
			market: "buy",
			currency: "EUR",
			period: "once",
			areaKeys: ["Dublin 8"],
			since: "2025-01-01T00:00:00.000Z",
		});
		expect(sales).toEqual([
			{
				id: "daft-sold:daft-1",
				source: "daft-sold",
				sourceId: "daft-1",
				market: "buy",
				price: { amount: 420_000, currency: "EUR", period: "once" },
				soldAt: "2026-06-01",
				addressKey: "1 main street dublin 8",
				areaKeys: ["Dublin 8", "Dublin"],
				size: { value: 100, unit: "m2" },
				layout: "house",
				rooms: { bedrooms: 3, bathrooms: 2 },
				attributes: { ber: "B2" },
				fetchedAt: "2027-01-01T00:00:00.000Z",
			},
		]);
		const cork = await store.findSales({
			market: "buy",
			currency: "EUR",
			period: "once",
			areaKeys: ["Cork"],
			since: "2025-01-01T00:00:00.000Z",
		});
		expect(cork.map((sale) => sale.id)).toEqual(["ppr:ppr-1"]);
		expect(cork[0]?.areaKeys).toEqual(["Cork"]);
	});

	it("filters sized sales, areas, dates, markets, and currencies", async () => {
		const { store } = testStore();
		await importSales({
			store,
			pack: irelandPack,
			clock,
			sales: [
				daftSale(),
				pprSale(),
				daftSale({
					sourceId: "sale-2",
					price: { amount: 500_000, currency: "GBP", period: "once" },
				}),
				daftSale({
					sourceId: "sale-3",
					address: { freeText: "3 Main Street, Dublin 8" },
					soldAt: "2020-01-01",
				}),
			],
		});
		const query = {
			market: "buy" as const,
			currency: "EUR",
			period: "once" as const,
			areaKeys: ["Dublin 8"],
			since: "2025-01-01T00:00:00.000Z",
		};
		expect(
			(await store.findSales(query)).map((sale) => sale.sourceId),
		).toEqual(["daft-1"]);
		expect(
			(
				await store.findSales({
					...query,
					areaKeys: ["Dublin", "Dublin 8", "Cork"],
					withSize: true,
				})
			).map((sale) => sale.sourceId),
		).toEqual(["daft-1"]);
	});

	it("upserts by source and source id", async () => {
		const { store } = testStore();
		await importSales({
			store,
			pack: irelandPack,
			clock,
			sales: [daftSale()],
		});
		const updated = await importSales({
			store,
			pack: irelandPack,
			clock,
			sales: [
				daftSale({
					price: { amount: 425_000, currency: "EUR", period: "once" },
				}),
			],
		});
		expect(updated.total).toBe(1);
		const sales = await store.findSales({
			market: "buy",
			currency: "EUR",
			period: "once",
			areaKeys: ["Dublin 8"],
			since: "2025-01-01T00:00:00.000Z",
		});
		expect(sales).toHaveLength(1);
		expect(sales[0]?.price.amount).toBe(425_000);
	});
});

describe("offer sale estimate through the application", () => {
	it("attaches a sale estimate to offer details", async () => {
		const { root, database } = testStore();
		writeInstance(root, {
			version: 1,
			name: "Home",
			country: "ie",
			market: "buy",
			interfaces: ["cli"],
		});
		const store = createSqliteStore(database);
		await store.saveDwelling({
			id: "dw-1",
			addressKey: "1 main street dublin 8",
			address: { freeText: "1 Main Street, Dublin 8" },
			size: { value: 100, unit: "m2" },
			rooms: { bedrooms: 3 },
			layout: "house",
			attributes: { ber: "B2" },
		});
		await store.saveOffer({
			id: "offer-1",
			dwellingId: "dw-1",
			provider: "daft",
			listingId: "daft-1",
			url: "https://example.invalid/daft-1",
			market: "buy",
			price: { amount: 450_000, currency: "EUR", period: "once" },
			images: [],
			description: "",
			fetchedAt: "2027-01-01T00:00:00.000Z",
			versions: [],
		});
		await importSales({
			store,
			pack: irelandPack,
			clock,
			sales: [400_000, 410_000, 420_000, 430_000, 440_000].map(
				(amount, index) =>
					daftSale({
						sourceId: `sale-${index}`,
						price: { amount, currency: "EUR", period: "once" },
					}),
			),
		});
		const app = await createApplication(root);
		const detail = await app.getOffer({
			memberId: DEFAULT_MEMBER_ID,
			offerId: "offer-1",
		});
		expect(detail.saleEstimate).toMatchObject({
			amount: 420_000,
			low: 410_000,
			high: 430_000,
			currency: "EUR",
			homes: 5,
			areas: ["Dublin 8"],
		});
		// The offer's own listing is an offer, not a historical sale; only the five sale rows count.
		expect(await store.countSales()).toBe(5);
	});
});
