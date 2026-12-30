import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import type { Decision } from "../src/core/domain/decision.js";
import type { Dwelling } from "../src/core/domain/dwelling.js";
import { DEFAULT_MEMBER_ID } from "../src/core/domain/member.js";
import type { Offer } from "../src/core/domain/offer.js";
import { OfferNotFoundError } from "../src/core/errors/offer.js";
import { getOffer } from "../src/core/services/offer.service.js";
import {
	createSqliteStore,
	closeStore,
	openStore,
} from "../src/adapters/secondary/storage/sqlite/store.js";

let cleanups: Array<() => void> = [];
afterEach(() => {
	for (const cleanup of cleanups) cleanup();
	cleanups = [];
});

const MEMBER = DEFAULT_MEMBER_ID;

function testStore(): ReturnType<typeof createSqliteStore> {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "housing-ops-"));
	const database = openStore(path.join(root, "housing.db"));
	cleanups.push(() => {
		closeStore(database);
		fs.rmSync(root, { recursive: true, force: true });
	});
	void (database as Database.Database);
	return createSqliteStore(database);
}

function dwellingFixture(): Dwelling {
	return {
		id: "dw-1",
		addressKey: "12 main street dublin 8|d08ab12",
		address: { freeText: "12 Main Street, Dublin 8" },
		rooms: { bedrooms: 2 },
		layout: "apartment",
		attributes: { ber: "B" },
	};
}

function offerFixture(): Offer {
	return {
		id: "offer-1",
		dwellingId: "dw-1",
		provider: "daft",
		listingId: "abc",
		url: "https://example.invalid/abc",
		market: "rent",
		price: { amount: 2200, currency: "EUR", period: "month" },
		images: [],
		description: "Bright apartment",
		fetchedAt: "2026-10-04T00:00:00.000Z",
		versions: [],
	};
}

async function seed(
	store: ReturnType<typeof createSqliteStore>,
): Promise<void> {
	await store.saveDwelling(dwellingFixture());
	await store.saveOffer(offerFixture());
	await store.recordVerdict("offer-1", "run-1", {
		filterId: "budget",
		outcome: "pass",
		reason: "",
	});
}

describe("getOffer", () => {
	it("returns the offer with the member's decision and the recorded verdicts", async () => {
		const store = testStore();
		await seed(store);
		const decision: Decision = {
			memberId: MEMBER,
			offerId: "offer-1",
			userStatus: "none",
		};
		await store.saveDecision(decision);
		const detail = await getOffer(store, MEMBER, "offer-1");
		expect(detail.offer.id).toBe("offer-1");
		expect(detail.dwelling.id).toBe("dw-1");
		expect(detail.decision).toEqual(decision);
		expect(detail.feed).toBeUndefined();
		expect(detail.analyses).toEqual([]);
		expect(detail.interactions).toEqual([]);
		expect(detail.verdicts).toEqual([
			{ filterId: "budget", outcome: "pass", reason: "" },
		]);
	});
	it("returns the feed entry when the offer is in the member's feed", async () => {
		const store = testStore();
		await seed(store);
		await store.addToFeed({
			memberId: MEMBER,
			offerId: "offer-1",
			addedAt: "2026-10-04T00:00:00.000Z",
			state: "to-evaluate",
		});
		const detail = await getOffer(store, MEMBER, "offer-1");
		expect(detail.feed).toMatchObject({
			memberId: MEMBER,
			offerId: "offer-1",
			state: "to-evaluate",
		});
		expect(detail.decision).toBeUndefined();
	});
	it("throws OfferNotFoundError for an unknown id", async () => {
		const store = testStore();
		await expect(getOffer(store, MEMBER, "missing")).rejects.toBeInstanceOf(
			OfferNotFoundError,
		);
	});
});
