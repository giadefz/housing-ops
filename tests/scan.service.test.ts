import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { createEventBus } from "../src/adapters/secondary/event-bus.js";
import {
	closeStore,
	createSqliteStore,
	openStore,
} from "../src/adapters/secondary/storage/sqlite/store.js";
import { findDecision } from "../src/adapters/secondary/storage/sqlite/decision.js";
import { findDwellingById } from "../src/adapters/secondary/storage/sqlite/dwelling.js";
import { saveMember } from "../src/adapters/secondary/storage/sqlite/member.js";
import { findOfferByListing } from "../src/adapters/secondary/storage/sqlite/offer.js";
import { irelandPack } from "../src/countries/ie/pack.js";
import type { Decision } from "../src/core/domain/decision.js";
import type {
	PipelineEvent,
	PipelinePayload,
} from "../src/core/domain/events.js";
import type { FeedMember } from "../src/core/domain/feed.js";
import type { Listing } from "../src/core/domain/listing.js";
import { DEFAULT_MEMBER_ID } from "../src/core/domain/member.js";
import { budgetFilter } from "../src/core/filters/budget.js";
import type { ClockPort } from "../src/core/ports/clock.port.js";
import type { EventBus } from "../src/core/ports/event-bus.port.js";
import type {
	FetchContext,
	ProviderPort,
} from "../src/core/ports/provider.port.js";
import type { OfferStorePort } from "../src/core/ports/store.port.js";
import type { Profile } from "../src/core/schemas/profile.js";
import type { FilterStage } from "../src/core/services/pipeline.service.js";
import { scan } from "../src/core/services/scan.service.js";

let cleanups: Array<() => void> = [];
afterEach(() => {
	for (const cleanup of cleanups) cleanup();
	cleanups = [];
});

const clock: ClockPort = { now: () => "2026-10-04T00:00:00.000Z" };
const budgetStage: FilterStage = { filter: budgetFilter, missing: "fail" };
const silentBus: EventBus = { on() {}, async emit() {} };
const MEMBER = DEFAULT_MEMBER_ID;

function testDatabase(): Database.Database {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "housing-ops-"));
	const database = openStore(path.join(root, "housing.db"));
	cleanups.push(() => {
		closeStore(database);
		fs.rmSync(root, { recursive: true, force: true });
	});
	return database;
}

function profile(overrides: Partial<Profile> = {}): Profile {
	return {
		market: "rent",
		country: "ie",
		budget: { max: 2200, currency: "EUR" },
		areas: ["Dublin 8"],
		gate: false,
		recheckHours: 48,
		...overrides,
	};
}

function memberFeeds(profileValue: Profile = profile()): FeedMember[] {
	return [{ memberId: MEMBER, profile: profileValue }];
}

function listing(id: string, overrides: Partial<Listing> = {}): Listing {
	return {
		listing_id: id,
		url: `https://example.invalid/${id}`,
		market: "rent",
		price: { amount: 2000, currency: "EUR", period: "month" },
		address_text: `${id} Main Street, Dublin 8`,
		extra: { ber: "B", eircode: `D08${id}` },
		...overrides,
	};
}

function providerOf(records: unknown[], id = "fake"): ProviderPort {
	return {
		id,
		country: "ie",
		markets: ["rent"],
		async *fetch(_config: unknown, _context: FetchContext) {
			for (const record of records) yield record as Listing;
		},
	};
}

function verdicts(database: Database.Database): unknown[] {
	return database.prepare("SELECT filter_id, outcome FROM verdicts").all();
}

async function decisionFor(
	database: Database.Database,
	listingId: string,
	provider = "fake",
): Promise<Decision | null> {
	const offer = await findOfferByListing(database, provider, listingId);
	return offer === null ? null : findDecision(database, MEMBER, offer.id);
}

async function feedStateFor(
	database: Database.Database,
	listingId: string,
	provider = "fake",
): Promise<string | null> {
	return feedStateForMember(database, MEMBER, listingId, provider);
}

async function feedStateForMember(
	database: Database.Database,
	memberId: string,
	listingId: string,
	provider = "fake",
): Promise<string | null> {
	const offer = await findOfferByListing(database, provider, listingId);
	if (offer === null) return null;
	const row = database
		.prepare("SELECT state FROM feed WHERE member_id = ? AND offer_id = ?")
		.get(memberId, offer.id) as { state: string } | undefined;
	return row?.state ?? null;
}

interface BatchWriteCounts {
	batches: number;
	dwellings: number;
	offers: number;
}

function countBatchWrites(
	store: OfferStorePort,
	calls: BatchWriteCounts,
): OfferStorePort {
	return {
		...store,
		saveScanBatch: async (runId, batch) => {
			calls.batches += 1;
			calls.dwellings += batch.dwellings.length;
			calls.offers += batch.offers.length;
			return store.saveScanBatch(runId, batch);
		},
	};
}

describe("scan", () => {
	it("normalizes, filters, and stores a passing listing into the pool and feed", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const result = await scan({
			providers: [providerOf([listing("a")])],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		});
		expect(result).toEqual({ fetched: 1, stored: 1, deadLettered: 0 });
		expect(await decisionFor(database, "a")).toBeNull();
		expect(await feedStateFor(database, "a")).toBe("accepted");
		expect(verdicts(database)).toEqual([
			{ filter_id: "budget", outcome: "pass" },
		]);
	});

	it("adds a passing offer to the feed as to-evaluate when the gate is on", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		await scan({
			providers: [providerOf([listing("a")])],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile({ gate: true }),
			members: memberFeeds(profile({ gate: true })),
			filters: [budgetStage],
		});
		expect(await decisionFor(database, "a")).toBeNull();
		expect(await feedStateFor(database, "a")).toBe("to-evaluate");
	});

	it("leaves a filtered-out offer out of the feed and records the failing verdict", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		await scan({
			providers: [providerOf([listing("a")])],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile({ budget: { max: 1000, currency: "EUR" } }),
			members: memberFeeds(
				profile({ budget: { max: 1000, currency: "EUR" } }),
			),
			filters: [budgetStage],
		});
		expect(await decisionFor(database, "a")).toBeNull();
		expect(await feedStateFor(database, "a")).toBeNull();
		expect(verdicts(database)).toEqual([
			{ filter_id: "budget", outcome: "fail" },
		]);
	});

	it("dead-letters a malformed listing", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const result = await scan({
			providers: [providerOf([listing("ok"), { listing_id: "bad" }])],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		});
		expect(result).toEqual({ fetched: 2, stored: 1, deadLettered: 1 });
		const dead: unknown[] = database
			.prepare("SELECT * FROM dead_letter")
			.all();
		expect(dead).toHaveLength(1);
	});

	it("keeps one version when re-scanning an unchanged listing", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const dependencies = {
			providers: [providerOf([listing("a")])],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		};
		await scan(dependencies);
		await scan(dependencies);
		const offer = await findOfferByListing(database, "fake", "a");
		expect(offer?.versions).toHaveLength(1);
		const offers: unknown[] = database
			.prepare("SELECT * FROM offers")
			.all();
		expect(offers).toHaveLength(1);
	});

	it("does not rewrite an unchanged offer or dwelling on re-scan", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const calls = { batches: 0, dwellings: 0, offers: 0 };
		const counting = countBatchWrites(store, calls);
		const dependencies = {
			providers: [providerOf([listing("a")])],
			events: silentBus,
			store: counting,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		};
		await scan(dependencies);
		await scan(dependencies);
		expect(calls).toEqual({ batches: 1, dwellings: 1, offers: 1 });
	});

	it("saves a changed dwelling without rewriting the unchanged offer", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const calls = { batches: 0, dwellings: 0, offers: 0 };
		const counting = countBatchWrites(store, calls);
		const base = {
			events: silentBus,
			store: counting,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		};
		await scan({
			...base,
			providers: [providerOf([listing("a", { bedrooms: 1 })])],
		});
		await scan({
			...base,
			providers: [providerOf([listing("a", { bedrooms: 2 })])],
		});
		expect(calls).toEqual({ batches: 2, dwellings: 2, offers: 1 });
		const offer = await findOfferByListing(database, "fake", "a");
		const dwelling =
			offer === null
				? null
				: await findDwellingById(database, offer.dwellingId);
		expect(dwelling?.rooms?.bedrooms).toBe(2);
	});

	it("stores records in batches of at most 100 with one lookup per batch", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const calls = { dwellingLookups: 0, offerLookups: 0, batches: 0 };
		const counting: OfferStorePort = {
			...store,
			findDwellingsByAddressKeys: async (keys) => {
				calls.dwellingLookups += 1;
				return store.findDwellingsByAddressKeys(keys);
			},
			findOffersByListing: async (provider, ids) => {
				calls.offerLookups += 1;
				return store.findOffersByListing(provider, ids);
			},
			saveScanBatch: async (runId, batch) => {
				calls.batches += 1;
				return store.saveScanBatch(runId, batch);
			},
		};
		const records = Array.from({ length: 150 }, (_, index) =>
			listing(`a${index}`),
		);
		const result = await scan({
			providers: [providerOf(records)],
			events: silentBus,
			store: counting,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		});
		expect(result).toEqual({ fetched: 150, stored: 150, deadLettered: 0 });
		expect(calls).toEqual({
			dwellingLookups: 2,
			offerLookups: 2,
			batches: 2,
		});
		const offers = database
			.prepare("SELECT COUNT(*) AS count FROM offers")
			.get() as { count: number };
		expect(offers.count).toBe(150);
	});

	it("dead-letters a batch whose write fails and keeps scanning", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const failing: OfferStorePort = {
			...store,
			saveScanBatch: async () => {
				throw new Error("disk full");
			},
		};
		const result = await scan({
			providers: [providerOf([listing("a"), listing("b")])],
			events: silentBus,
			store: failing,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		});
		expect(result).toEqual({ fetched: 2, stored: 0, deadLettered: 2 });
		const dead: unknown[] = database
			.prepare("SELECT * FROM dead_letter")
			.all();
		expect(dead).toHaveLength(2);
	});

	it("resolves duplicate addresses and listings within one batch", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const shared = {
			address_text: "1 Same Street, Dublin 8",
			extra: { ber: "B", eircode: "D08AAAA" },
		};
		await scan({
			providers: [
				providerOf([
					listing("x", shared),
					listing("y", shared),
					listing("x", shared),
				]),
			],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		});
		const dwellings = database
			.prepare("SELECT COUNT(*) AS count FROM dwellings")
			.get() as { count: number };
		const offers = database
			.prepare("SELECT COUNT(*) AS count FROM offers")
			.get() as { count: number };
		expect(dwellings.count).toBe(1);
		expect(offers.count).toBe(2);
	});

	it("adds a version when a re-scan finds a change", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const base = {
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		};
		await scan({ ...base, providers: [providerOf([listing("a")])] });
		await scan({
			...base,
			providers: [
				providerOf([
					listing("a", {
						price: {
							amount: 1800,
							currency: "EUR",
							period: "month",
						},
					}),
				]),
			],
		});
		const offer = await findOfferByListing(database, "fake", "a");
		expect(offer?.versions).toHaveLength(2);
		expect(offer?.price.amount).toBe(1800);
		const offers: unknown[] = database
			.prepare("SELECT id FROM offers")
			.all();
		const versions = database
			.prepare("SELECT COUNT(*) AS count FROM offer_versions")
			.get() as { count: number };
		expect(offers).toHaveLength(1);
		expect(versions.count).toBe(2);
	});

	it("resolves one dwelling for the same address from two providers", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const shared = {
			address_text: "1 Same Street, Dublin 8",
			extra: { ber: "B", eircode: "D08AAAA" },
		};
		await scan({
			providers: [
				providerOf([listing("x", shared)], "one"),
				providerOf([listing("y", shared)], "two"),
			],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		});
		const dwellings: unknown[] = database
			.prepare("SELECT id FROM dwellings")
			.all();
		const offers: unknown[] = database
			.prepare("SELECT provider, dwelling_id FROM offers")
			.all();
		const dwellingIds = offers.map(
			(row) => (row as { dwelling_id: string }).dwelling_id,
		);
		expect(dwellings).toHaveLength(1);
		expect(offers).toHaveLength(2);
		expect(new Set(dwellingIds).size).toBe(1);
	});
});

describe("scan publishing", () => {
	function spyBus(): { bus: EventBus; emitted: PipelineEvent[] } {
		const emitted: PipelineEvent[] = [];
		const bus: EventBus = {
			on() {},
			async emit(event) {
				emitted.push(event);
			},
		};
		return { bus, emitted };
	}

	it("emits offer.passed for a newly passing offer", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const { bus, emitted } = spyBus();
		await scan({
			providers: [providerOf([listing("a")])],
			events: bus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		});
		expect(emitted).toEqual(["offer.passed"]);
	});

	it("emits offer.updated when a relist changes", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const { bus, emitted } = spyBus();
		const base = {
			store,
			events: bus,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		};
		await scan({ ...base, providers: [providerOf([listing("a")])] });
		await scan({
			...base,
			providers: [
				providerOf([
					listing("a", {
						price: {
							amount: 1800,
							currency: "EUR",
							period: "month",
						},
					}),
				]),
			],
		});
		expect(emitted).toEqual(["offer.passed", "offer.updated"]);
	});

	it("builds each member's feed with one lookup and one insert", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		await saveMember(database, {
			id: "bob",
			name: "Bob",
			role: "member",
			createdAt: "2026-10-04T00:00:00.000Z",
		});
		const calls = { lookups: 0, inserts: 0 };
		const counting: OfferStorePort = {
			...store,
			findFeedEntries: async (memberId, offerIds) => {
				calls.lookups += 1;
				return store.findFeedEntries(memberId, offerIds);
			},
			addFeedEntries: async (entries) => {
				calls.inserts += 1;
				return store.addFeedEntries(entries);
			},
		};
		const records = Array.from({ length: 150 }, (_, index) =>
			listing(`a${index}`),
		);
		const local = profile({ gate: true });
		await scan({
			providers: [providerOf(records)],
			events: silentBus,
			store: counting,
			pack: irelandPack,
			clock,
			poolProfile: local,
			members: [
				{ memberId: MEMBER, profile: local },
				{ memberId: "bob", profile: local },
			],
			filters: [budgetStage],
		});
		expect(calls).toEqual({ lookups: 2, inserts: 2 });
		const feed = database
			.prepare("SELECT COUNT(*) AS count FROM feed")
			.get() as { count: number };
		expect(feed.count).toBe(300);
	});

	it("carries the member's decision on offer.updated after a relist", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const payloads: PipelinePayload[] = [];
		const bus: EventBus = {
			on() {},
			async emit(_event, payload) {
				payloads.push(payload);
			},
		};
		const base = {
			store,
			events: bus,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		};
		await scan({
			...base,
			providers: [providerOf([listing("a")])],
		});
		const offer = await findOfferByListing(database, "fake", "a");
		expect(offer).not.toBeNull();
		await store.saveDecision({
			memberId: MEMBER,
			offerId: offer?.id ?? "",
			marketStatus: "screened",
			userStatus: "none",
		});
		await scan({
			...base,
			providers: [
				providerOf([
					listing("a", {
						price: {
							amount: 1800,
							currency: "EUR",
							period: "month",
						},
					}),
				]),
			],
		});
		const update = payloads.find((payload) => "decision" in payload);
		expect(update?.decision?.marketStatus).toBe("screened");
	});

	it("does not re-emit offer.passed when a re-scan finds nothing new", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const { bus, emitted } = spyBus();
		const dependencies = {
			providers: [providerOf([listing("a")])],
			events: bus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		};
		await scan(dependencies);
		await scan(dependencies);
		expect(emitted).toEqual(["offer.passed"]);
	});

	it("carries the feed entry, not a decision, on offer.passed", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const payloads: PipelinePayload[] = [];
		const bus: EventBus = {
			on() {},
			async emit(_event, payload) {
				payloads.push(payload);
			},
		};
		await scan({
			providers: [providerOf([listing("a")])],
			events: bus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		});
		expect(payloads).toHaveLength(1);
		expect(payloads[0]).toMatchObject({
			feed: { memberId: MEMBER, state: "accepted" },
		});
		expect(payloads[0]).not.toHaveProperty("decision");
	});

	it("keeps the scan successful when a handler throws", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const bus = createEventBus(() => {});
		bus.on("offer.passed", () => {
			throw new Error("boom");
		});
		const result = await scan({
			providers: [providerOf([listing("a")])],
			events: bus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		});
		expect(result.stored).toBe(1);
	});
});

describe("scan gate", () => {
	it("never creates a decision when the gate is off", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		await scan({
			providers: [providerOf([listing("a")])],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile({ gate: false }),
			members: memberFeeds(profile({ gate: false })),
			filters: [budgetStage],
		});
		expect(await decisionFor(database, "a")).toBeNull();
		expect(await feedStateFor(database, "a")).toBe("accepted");
	});

	it("records no decision when the gate is on, and still emits offer.passed", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const emitted: PipelineEvent[] = [];
		const bus: EventBus = {
			on() {},
			async emit(event) {
				emitted.push(event);
			},
		};
		await scan({
			providers: [providerOf([listing("a")])],
			events: bus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile({ gate: true }),
			members: memberFeeds(profile({ gate: true })),
			filters: [budgetStage],
		});
		expect(await decisionFor(database, "a")).toBeNull();
		expect(await feedStateFor(database, "a")).toBe("to-evaluate");
		expect(emitted).toEqual(["offer.passed"]);
	});
});

describe("scan pool", () => {
	function poolIds(database: Database.Database): string[] {
		const rows: unknown[] = database
			.prepare("SELECT offer_id FROM pool ORDER BY entered_at")
			.all();
		return rows.map((row) => (row as { offer_id: string }).offer_id);
	}

	it("adds a passing listing to the pool", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		await scan({
			providers: [providerOf([listing("a")])],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		});
		const offer = await findOfferByListing(database, "fake", "a");
		expect(poolIds(database)).toEqual([offer?.id]);
	});

	it("does not add a filtered-out listing to the pool", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		await scan({
			providers: [providerOf([listing("a")])],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile({ budget: { max: 1000, currency: "EUR" } }),
			members: memberFeeds(
				profile({ budget: { max: 1000, currency: "EUR" } }),
			),
			filters: [budgetStage],
		});
		expect(poolIds(database)).toEqual([]);
	});

	it("keeps one pool row when re-scanning an unchanged listing", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const dependencies = {
			providers: [providerOf([listing("a")])],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		};
		await scan(dependencies);
		await scan(dependencies);
		expect(poolIds(database)).toHaveLength(1);
	});
});

describe("scan feed", () => {
	function feedStates(database: Database.Database): string[] {
		const rows: unknown[] = database
			.prepare("SELECT state FROM feed ORDER BY added_at")
			.all();
		return rows.map((row) => (row as { state: string }).state);
	}

	it("adds a passing listing to the feed as accepted when the gate is off", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		await scan({
			providers: [providerOf([listing("a")])],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile({ gate: false }),
			members: memberFeeds(profile({ gate: false })),
			filters: [budgetStage],
		});
		expect(feedStates(database)).toEqual(["accepted"]);
	});

	it("adds a passing listing to the feed as to-evaluate when the gate is on", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		await scan({
			providers: [providerOf([listing("a")])],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile({ gate: true }),
			members: memberFeeds(profile({ gate: true })),
			filters: [budgetStage],
		});
		expect(feedStates(database)).toEqual(["to-evaluate"]);
	});

	it("shares one feed timestamp across the listings found in a scan", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		let tick = 0;
		const tickingClock: ClockPort = {
			now: () =>
				`2026-10-04T00:00:${String(tick++).padStart(2, "0")}.000Z`,
		};
		await scan({
			providers: [providerOf([listing("a"), listing("b"), listing("c")])],
			events: silentBus,
			store,
			pack: irelandPack,
			clock: tickingClock,
			poolProfile: profile(),
			members: memberFeeds(profile()),
			filters: [budgetStage],
		});
		const rows = database
			.prepare("SELECT DISTINCT added_at FROM feed ORDER BY added_at")
			.all() as Array<{ added_at: string }>;
		expect(rows).toEqual([{ added_at: "2026-10-04T00:00:00.000Z" }]);
	});

	it("does not add a filtered-out listing to the feed", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		await scan({
			providers: [providerOf([listing("a")])],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile({ budget: { max: 1000, currency: "EUR" } }),
			members: memberFeeds(
				profile({ budget: { max: 1000, currency: "EUR" } }),
			),
			filters: [budgetStage],
		});
		expect(feedStates(database)).toEqual([]);
	});

	it("keeps one feed row when re-scanning an unchanged listing", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		const dependencies = {
			providers: [providerOf([listing("a")])],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile(),
			members: memberFeeds(),
			filters: [budgetStage],
		};
		await scan(dependencies);
		await scan(dependencies);
		expect(feedStates(database)).toHaveLength(1);
	});
});

describe("scan cascade", () => {
	it("builds independent member feeds over one pool", async () => {
		const database = testDatabase();
		const store = createSqliteStore(database);
		await saveMember(database, {
			id: "bob",
			name: "Bob",
			role: "member",
			createdAt: "2026-10-04T00:00:00.000Z",
		});
		const local = profile();
		const bob = profile({
			budget: { max: 1500, currency: "EUR" },
		});
		await scan({
			providers: [
				providerOf([
					listing("cheap", {
						price: {
							amount: 1400,
							currency: "EUR",
							period: "month",
						},
					}),
					listing("mid", {
						price: {
							amount: 2000,
							currency: "EUR",
							period: "month",
						},
					}),
				]),
			],
			events: silentBus,
			store,
			pack: irelandPack,
			clock,
			poolProfile: local,
			members: [
				{ memberId: MEMBER, profile: local },
				{ memberId: "bob", profile: bob },
			],
			filters: [budgetStage],
		});
		expect(await feedStateForMember(database, MEMBER, "cheap")).toBe(
			"accepted",
		);
		expect(await feedStateForMember(database, MEMBER, "mid")).toBe(
			"accepted",
		);
		expect(await feedStateForMember(database, "bob", "cheap")).toBe(
			"accepted",
		);
		expect(await feedStateForMember(database, "bob", "mid")).toBeNull();
	});
});
