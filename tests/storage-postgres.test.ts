import { Client } from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPostgresStoreFactory } from "../src/adapters/secondary/storage/postgres/factory.js";
import { SCHEMA_VERSION } from "../src/adapters/secondary/storage/postgres/migrate.js";
import { StoreNotInitializedError } from "../src/core/errors/storage.js";
import type { Analysis, Interaction } from "../src/core/domain/analysis.js";
import type { Decision } from "../src/core/domain/decision.js";
import type { Dwelling } from "../src/core/domain/dwelling.js";
import { DEFAULT_MEMBER_ID } from "../src/core/domain/member.js";

import type { Offer } from "../src/core/domain/offer.js";
import type {
	OfferStorePort,
	StoreHandle,
} from "../src/core/ports/store.port.js";
import type { Config } from "../src/core/schemas/config.js";
import type { Profile } from "../src/core/schemas/profile.js";
import type { Listing } from "../src/core/domain/listing.js";
import type {
	FetchContext,
	ProviderPort,
} from "../src/core/ports/provider.port.js";
import type { EventBus } from "../src/core/ports/event-bus.port.js";
import type { ClockPort } from "../src/core/ports/clock.port.js";
import { budgetFilter } from "../src/core/filters/budget.js";
import type { FilterStage } from "../src/core/services/pipeline.service.js";
import { scan } from "../src/core/services/scan.service.js";
import {
	emptyFeed,
	fillFeed,
	getFeedStatus,
} from "../src/core/services/feed.service.js";
import { setVerdict } from "../src/core/services/verdict.service.js";
import { interact } from "../src/core/services/interaction.service.js";
import { listQueue } from "../src/core/services/queue.service.js";
import { buildDigest } from "../src/core/services/digest.service.js";
import type { SaleRecord } from "../src/core/domain/sale.js";
import { irelandPack } from "../src/countries/ie/pack.js";
import { feedOrderKey } from "../src/adapters/secondary/storage/shared/feed-order.js";

const testUrl = process.env["TEST_DATABASE_URL"];
const describePostgres = testUrl === undefined ? describe.skip : describe;

async function resetDatabase(): Promise<void> {
	const client = new Client({ connectionString: testUrl });
	await client.connect();
	try {
		await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
	} finally {
		await client.end();
	}
}

function factory() {
	return createPostgresStoreFactory(testUrl ?? "postgres://localhost/unused");
}

function dwellingFixture(overrides: Partial<Dwelling> = {}): Dwelling {
	return {
		id: "dw-1",
		addressKey: "12 main street dublin 8|d08ab12",
		address: { freeText: "12 Main Street, Dublin 8" },
		size: { value: 85, unit: "m2" },
		rooms: { bedrooms: 2 },
		layout: "apartment",
		attributes: { ber: "B" },
		...overrides,
	};
}

function offerFixture(id = "offer-1", overrides: Partial<Offer> = {}): Offer {
	return {
		id,
		dwellingId: "dw-1",
		provider: "daft",
		listingId: id,
		url: `https://example.invalid/${id}`,
		market: "rent",
		price: { amount: 2200, currency: "EUR", period: "month" },
		images: [],
		description: "Bright apartment",
		fetchedAt: "2026-10-04T00:00:00.000Z",
		versions: [
			{
				version: 1,
				fetchedAt: "2026-10-04T00:00:00.000Z",
				price: { amount: 2200, currency: "EUR", period: "month" },
				payload: { source: "test" },
			},
		],
		...overrides,
	};
}

function configFixture(): Config {
	return {
		pipeline: {
			version: 1,
			filters: [{ id: "budget", enabled: true, missing: "skip" }],
		},
		providers: { version: 1, providers: [] },
		publishers: { version: 1, publishers: [] },
	};
}

function profileFixture(): Profile {
	return {
		market: "rent",
		country: "ie",
		budget: { max: 2200, currency: "EUR" },
		areas: ["Dublin 8"],
		gate: true,
		recheckHours: 48,
	};
}

function listingFixture(id: string, amount: number): Listing {
	return {
		listing_id: id,
		url: `https://example.invalid/${id}`,
		market: "rent",
		price: { amount, currency: "EUR", period: "month" },
		address_text: `${id} Main Street, Dublin 8`,
		extra: { ber: "B", eircode: `D08${id.toUpperCase()}` },
	};
}

function decisionFixture(
	memberId: string,
	offerId: string,
	overrides: Partial<Decision> = {},
): Decision {
	return { memberId, offerId, userStatus: "none", ...overrides };
}

function analysisFixture(
	id: string,
	memberId: string,
	offerId: string,
): Analysis {
	return {
		id,
		memberId,
		offerId,
		tier: "triage",
		verdict: "screened",
		reason: "looks fine",
		pros: ["bright"],
		cons: [],
		author: "agent",
		createdAt: "2026-10-04T00:00:00.000Z",
	};
}

function interactionFixture(
	id: string,
	memberId: string,
	offerId: string,
	action: Interaction["action"],
	reason?: string,
): Interaction {
	return {
		id,
		memberId,
		offerId,
		action,
		reason,
		createdAt: "2026-10-04T00:00:00.000Z",
	};
}

async function seedOffer(
	store: OfferStorePort,
	id = "offer-1",
	overrides: Partial<Offer> = {},
): Promise<void> {
	await store.saveDwelling(dwellingFixture());
	await store.saveOffer(offerFixture(id, overrides));
}

describePostgres("postgres store factory", () => {
	beforeEach(resetDatabase);

	it("describes a missing schema, initialises, and reopens", async () => {
		const stores = factory();
		const root = "/unused";
		expect(await stores.describe(root)).toEqual({
			location: expect.stringContaining("postgres://"),
			schemaVersion: null,
		});
		await expect(stores.open(root)).rejects.toThrow(
			StoreNotInitializedError,
		);
		const initialized = await stores.init(root);
		expect(initialized.schemaVersion).toBe(SCHEMA_VERSION);
		expect(await stores.describe(root)).toEqual(initialized);
		const handle = await stores.open(root);
		expect(
			(await handle.store.listMembers()).map((member) => member.id),
		).toEqual([DEFAULT_MEMBER_ID]);
		handle.close();
	});
});

describePostgres("postgres store", () => {
	let handle: StoreHandle;
	let store: OfferStorePort;

	beforeEach(async () => {
		await resetDatabase();
		await factory().init("/unused");
		handle = await factory().open("/unused");
		store = handle.store;
	});

	afterEach(() => handle.close());

	it("round-trips config, profiles, and members", async () => {
		expect(await store.readConfig()).toBeNull();
		await store.writeConfig(configFixture());
		expect(await store.readConfig()).toEqual(configFixture());
		await store.writeMemberProfile(DEFAULT_MEMBER_ID, profileFixture());
		expect(await store.readMemberProfile(DEFAULT_MEMBER_ID)).toEqual(
			profileFixture(),
		);
		expect(await store.readMemberProfile("missing")).toBeNull();
		expect((await store.listMembers()).map((m) => m.id)).toEqual([
			DEFAULT_MEMBER_ID,
		]);
	});

	it("stores dwellings and offers with versions and batch lookups", async () => {
		await seedOffer(store);
		expect(await store.findDwellingByAddressKey("missing")).toBeNull();
		expect(
			(
				await store.findDwellingByAddressKey(
					"12 main street dublin 8|d08ab12",
				)
			)?.id,
		).toBe("dw-1");
		expect(
			(
				await store.findDwellingsByAddressKeys([
					"12 main street dublin 8|d08ab12",
					"missing",
				])
			).map((d) => d.id),
		).toEqual(["dw-1"]);
		expect(await store.findOffer("missing")).toBeNull();
		expect((await store.findOffer("offer-1"))?.versions).toHaveLength(1);
		expect((await store.findOfferByListing("daft", "offer-1"))?.id).toBe(
			"offer-1",
		);
		expect(await store.findOfferByListing("daft", "missing")).toBeNull();
		expect(
			(
				await store.findOffersByListing("daft", ["offer-1", "missing"])
			).map((offer) => offer.id),
		).toEqual(["offer-1"]);
		expect((await store.findOffers(["offer-1"]))[0]?.versions).toHaveLength(
			1,
		);
		await store.saveDwelling(
			dwellingFixture({
				id: "dw-2",
				addressKey: "other key",
				address: { freeText: "2 Other Street" },
			}),
		);
		await store.saveOffer(offerFixture("offer-2", { dwellingId: "dw-2" }));
		const changed = offerFixture("offer-1", {
			price: { amount: 2000, currency: "EUR", period: "month" },
			versions: [
				...offerFixture("offer-1").versions,
				{
					version: 2,
					fetchedAt: "2026-10-05T00:00:00.000Z",
					price: { amount: 2000, currency: "EUR", period: "month" },
					payload: { source: "changed" },
				},
			],
		});
		await store.saveOffer(changed);
		expect((await store.findOffer("offer-1"))?.versions).toHaveLength(2);
	});

	it("binds an invited email to a subject and consumes the invite", async () => {
		await store.saveInvite({
			email: "bob@example.com",
			role: "member",
			createdAt: "2026-10-04T00:00:00.000Z",
		});
		expect(await store.listInvites()).toHaveLength(1);
		const member = await store.resolveMemberIdentity(
			{ subject: "sub-bob", email: " Bob@Example.com ", name: "Bob" },
			"2026-10-05T00:00:00.000Z",
		);
		expect(member).toMatchObject({ name: "Bob", role: "member" });
		expect(await store.listInvites()).toEqual([]);
		const again = await store.resolveMemberIdentity(
			{ subject: "sub-bob" },
			"2026-10-06T00:00:00.000Z",
		);
		expect(again?.id).toBe(member?.id);
		expect(
			await store.resolveMemberIdentity(
				{ subject: "sub-unknown", email: "nobody@example.com" },
				"2026-10-05T00:00:00.000Z",
			),
		).toBeNull();
		expect((await store.listMembers()).map((m) => m.id)).toContain(
			member?.id,
		);
	});

	it("stores historical sales and finds them by area hierarchy", async () => {
		const sale = (id: string, areaKeys: string[]): SaleRecord => ({
			id: `daft-sold:${id}`,
			source: "daft-sold",
			sourceId: id,
			market: "buy",
			price: { amount: 420_000, currency: "EUR", period: "once" },
			soldAt: "2026-06-01",
			askingPrice: 400_000,
			addressKey: "1 main street dublin 8",
			areaKeys,
			size: { value: 100, unit: "m2" },
			layout: "house",
			rooms: { bedrooms: 3 },
			attributes: { ber: "B2" },
			fetchedAt: "2027-01-01T00:00:00.000Z",
		});
		await store.saveSales([
			sale("a", ["Dublin 8", "Dublin"]),
			sale("b", ["Cork"]),
		]);
		expect(await store.countSales()).toBe(2);
		const found = await store.findSales({
			market: "buy",
			currency: "EUR",
			period: "once",
			areaKeys: ["Dublin 8", "Dublin"],
			since: "2025-01-01T00:00:00.000Z",
			withSize: true,
		});
		expect(found.map((entry) => entry.id)).toEqual(["daft-sold:a"]);
		expect(found[0]?.areaKeys).toEqual(["Dublin 8", "Dublin"]);
	});

	it("lists the homes whose size is known, for the prices of an area", async () => {
		await seedOffer(store);
		expect(await store.listPricedHomes()).toEqual([
			{
				dwellingId: "dw-1",
				market: "rent",
				price: offerFixture().price,
				size: dwellingFixture().size,
				address: dwellingFixture().address,
				attributes: dwellingFixture().attributes,
			},
		]);
	});

	it("matches an offer only while two members like it", async () => {
		await seedOffer(store);
		await seedOffer(store, "offer-2");
		const join = async (name: string): Promise<string> => {
			const email = `${name}@example.com`;
			const createdAt = "2026-10-04T00:00:00.000Z";
			await store.saveInvite({ email, role: "member", createdAt });
			const member = await store.resolveMemberIdentity(
				{ subject: name, email, name },
				createdAt,
			);
			return member?.id ?? "";
		};
		const alice = await join("alice");
		const bob = await join("bob");
		const clock = { now: () => "2026-10-05T00:00:00.000Z" };
		const react = (
			memberId: string,
			offerId: string,
			action: Interaction["action"],
		) => interact({ store, clock, memberId, offerId, input: { action } });

		await react(alice, "offer-1", "favorited");
		await react(bob, "offer-1", "viewed");
		expect(await store.listMatches(alice)).toEqual([]);
		expect(await store.listMatches(bob)).toEqual([]);

		await react(bob, "offer-1", "favorited");
		clock.now = () => "2026-10-06T00:00:00.000Z";
		await react(alice, "offer-2", "favorited");
		await react(bob, "offer-2", "favorited");
		await react(bob, "offer-2", "viewing-requested");
		expect(await store.listMatches(alice)).toMatchObject([
			{
				offer: { id: "offer-2", userStatus: "favorited" },
				likedBy: [
					{
						memberId: bob,
						name: "bob",
						userStatus: "viewing_requested",
					},
				],
			},
			{ offer: { id: "offer-1" }, likedBy: [{ memberId: bob }] },
		]);

		await react(bob, "offer-2", "rejected");
		expect(
			(await store.listMatches(alice)).map(({ offer }) => offer.id),
		).toEqual(["offer-1"]);
	});

	it("saves a scan batch transactionally and returns pool entry times", async () => {
		const dwelling = dwellingFixture();
		const offer = offerFixture();
		const stored = await store.saveScanBatch("run-1", {
			dwellings: [dwelling],
			offers: [offer],
			verdicts: [
				{
					offerId: "offer-1",
					verdict: {
						filterId: "budget",
						outcome: "pass",
						reason: "",
					},
				},
			],
			pool: [
				{ offerId: "offer-1", enteredAt: "2026-10-04T00:00:00.000Z" },
			],
		});
		expect(stored).toEqual([
			{ offerId: "offer-1", enteredAt: "2026-10-04T00:00:00.000Z" },
		]);
		const again = await store.saveScanBatch("run-2", {
			dwellings: [],
			offers: [],
			verdicts: [],
			pool: [
				{ offerId: "offer-1", enteredAt: "2026-10-05T00:00:00.000Z" },
			],
		});
		expect(again).toEqual([
			{ offerId: "offer-1", enteredAt: "2026-10-04T00:00:00.000Z" },
		]);
		expect(await store.listVerdicts("offer-1")).toHaveLength(1);
		const details = await store.listStoredOffers(10);
		expect(details).toHaveLength(1);
		expect(details[0]?.dwelling.id).toBe("dw-1");
		expect("versions" in (details[0]?.offer ?? {})).toBe(false);
	});

	it("maintains the pool, feed, cursor, and their counts", async () => {
		await seedOffer(store);
		expect(
			await store.addToPool("offer-1", "2026-10-04T00:00:00.000Z"),
		).toBe("2026-10-04T00:00:00.000Z");
		expect(
			await store.addToPool("offer-1", "2026-10-06T00:00:00.000Z"),
		).toBe("2026-10-04T00:00:00.000Z");
		await store.saveDecision(
			decisionFixture(DEFAULT_MEMBER_ID, "offer-1", {
				marketStatus: "screened",
			}),
		);
		const batch = await store.listPoolBatch({
			memberId: DEFAULT_MEMBER_ID,
			cursor: null,
			limit: 10,
		});
		expect(batch).toHaveLength(1);
		expect(batch[0]?.marketStatus).toBe("screened");
		expect(batch[0]?.inFeed).toBe(false);
		expect("versions" in (batch[0]?.offer ?? {})).toBe(false);
		await store.addFeedEntries([
			{
				memberId: DEFAULT_MEMBER_ID,
				offerId: "offer-1",
				addedAt: "2026-10-04T00:00:00.000Z",
				state: "to-evaluate",
			},
		]);
		expect(
			await store.findFeedEntry(DEFAULT_MEMBER_ID, "offer-1"),
		).toMatchObject({ state: "to-evaluate" });
		expect(
			await store.findFeedEntries(DEFAULT_MEMBER_ID, [
				"offer-1",
				"missing",
			]),
		).toHaveLength(1);
		expect(await store.countFeed(DEFAULT_MEMBER_ID)).toBe(1);
		expect(await store.countUnjudged(DEFAULT_MEMBER_ID)).toBe(0);
		const feedOffers = await store.listFeedOffers(DEFAULT_MEMBER_ID, 10);
		expect(feedOffers[0]?.offer.versions).toHaveLength(1);
		await store.saveFeedCursor({
			memberId: DEFAULT_MEMBER_ID,
			enteredAt: "2026-10-04T00:00:00.000Z",
			offerId: "offer-1",
		});
		expect(await store.findFeedCursor(DEFAULT_MEMBER_ID)).toEqual({
			memberId: DEFAULT_MEMBER_ID,
			enteredAt: "2026-10-04T00:00:00.000Z",
			offerId: "offer-1",
		});
		await store.resetFeed(DEFAULT_MEMBER_ID);
		expect(await store.countFeed(DEFAULT_MEMBER_ID)).toBe(0);
		expect(await store.findFeedCursor(DEFAULT_MEMBER_ID)).toBeNull();
	});

	it("orders the to-evaluate feed by a stable member/offer hash", async () => {
		const ids = ["a", "b", "c", "d", "e", "f"];
		for (const id of ids) await seedOffer(store, id);
		await store.addFeedEntries(
			ids.map((id) => ({
				memberId: DEFAULT_MEMBER_ID,
				offerId: id,
				addedAt: "2026-10-04T00:00:00.000Z",
				state: "to-evaluate",
			})),
		);
		const expected = [...ids].sort(
			(left, right) =>
				feedOrderKey(DEFAULT_MEMBER_ID, left).localeCompare(
					feedOrderKey(DEFAULT_MEMBER_ID, right),
				) || left.localeCompare(right),
		);
		const first = await store.listQueue(DEFAULT_MEMBER_ID, {
			view: "to-evaluate",
			limit: 10,
		});
		const second = await store.listQueue(DEFAULT_MEMBER_ID, {
			view: "to-evaluate",
			limit: 10,
		});
		expect(first.map((offer) => offer.id)).toEqual(expected);
		expect(second.map((offer) => offer.id)).toEqual(expected);
	});

	it("shows newer feed batches first and stably shuffles within a batch", async () => {
		const older = ["o1", "o2", "o3"];
		const newer = ["n1", "n2", "n3"];
		for (const id of [...older, ...newer]) await seedOffer(store, id);
		await store.addFeedEntries([
			...older.map((offerId) => ({
				memberId: DEFAULT_MEMBER_ID,
				offerId,
				addedAt: "2026-10-04T00:00:00.000Z",
				state: "to-evaluate" as const,
			})),
			...newer.map((offerId) => ({
				memberId: DEFAULT_MEMBER_ID,
				offerId,
				addedAt: "2026-10-05T00:00:00.000Z",
				state: "to-evaluate" as const,
			})),
		]);
		const shuffled = (ids: string[]) =>
			[...ids].sort(
				(left, right) =>
					feedOrderKey(DEFAULT_MEMBER_ID, left).localeCompare(
						feedOrderKey(DEFAULT_MEMBER_ID, right),
					) || left.localeCompare(right),
			);
		const expected = [...shuffled(newer), ...shuffled(older)];
		const queue = await store.listQueue(DEFAULT_MEMBER_ID, {
			view: "to-evaluate",
			limit: 10,
		});
		const offers = await store.listFeedOffers(DEFAULT_MEMBER_ID, 10);
		expect(queue.map((offer) => offer.id)).toEqual(expected);
		expect(offers.map((entry) => entry.offer.id)).toEqual(expected);
	});

	it("serves decisions, member offers, and queue views", async () => {
		await seedOffer(store, "offer-1");
		await store.saveDwelling(
			dwellingFixture({
				id: "dw-2",
				addressKey: "second key",
				address: { freeText: "2 Second Street" },
			}),
		);
		await store.saveOffer(
			offerFixture("offer-2", {
				dwellingId: "dw-2",
				fetchedAt: "2026-10-05T00:00:00.000Z",
			}),
		);
		await store.addFeedEntries([
			{
				memberId: DEFAULT_MEMBER_ID,
				offerId: "offer-1",
				addedAt: "2026-10-04T00:00:00.000Z",
				state: "to-evaluate",
			},
		]);
		const toEvaluate = await store.listQueue(DEFAULT_MEMBER_ID, {
			view: "to-evaluate",
			limit: 10,
		});
		expect(toEvaluate.map((summary) => summary.id)).toEqual(["offer-1"]);
		expect(await store.countQueue(DEFAULT_MEMBER_ID, "to-evaluate")).toBe(
			1,
		);
		await store.saveDecision(
			decisionFixture(DEFAULT_MEMBER_ID, "offer-1", {
				marketStatus: "screened",
				userStatus: "viewed",
			}),
		);
		expect(
			(await store.findDecision(DEFAULT_MEMBER_ID, "offer-1"))
				?.marketStatus,
		).toBe("screened");
		expect(
			await store.findDecisions(DEFAULT_MEMBER_ID, ["offer-1"]),
		).toHaveLength(1);
		expect(await store.listDecisionsForOffer("offer-1")).toHaveLength(1);
		const judged = await store.listQueue(DEFAULT_MEMBER_ID, {
			view: "screened",
			limit: 10,
		});
		expect(judged.map((summary) => summary.id)).toEqual(["offer-1"]);
		expect(await store.countQueue(DEFAULT_MEMBER_ID, "screened")).toBe(1);
		const memberOffers = await store.listMemberOffers(DEFAULT_MEMBER_ID, {
			status: "screened",
			limit: 10,
		});
		expect(memberOffers[0]?.offer.versions).toHaveLength(1);
		expect(memberOffers[0]?.decision.marketStatus).toBe("screened");
	});

	it("stores verdicts, analyses, interactions, and the digest", async () => {
		await seedOffer(store, "offer-1");
		await store.recordVerdict("offer-1", "run-1", {
			filterId: "budget",
			outcome: "pass",
			reason: "",
		});
		await store.recordVerdict("offer-1", "run-1", {
			filterId: "size",
			outcome: "fail",
			reason: "too small",
		});
		expect(
			(await store.listVerdicts("offer-1")).map((v) => v.filterId),
		).toEqual(["budget", "size"]);
		await store.recordAnalysis(
			analysisFixture("an-1", DEFAULT_MEMBER_ID, "offer-1"),
		);
		expect(
			await store.listAnalyses(DEFAULT_MEMBER_ID, "offer-1"),
		).toHaveLength(1);
		await store.recordInteraction(
			interactionFixture("in-1", DEFAULT_MEMBER_ID, "offer-1", "viewed"),
		);
		await store.recordInteraction(
			interactionFixture(
				"in-2",
				DEFAULT_MEMBER_ID,
				"offer-1",
				"favorited",
			),
		);
		await store.recordInteraction(
			interactionFixture(
				"in-3",
				DEFAULT_MEMBER_ID,
				"offer-1",
				"rejected",
				"no parking",
			),
		);
		expect(
			await store.listInteractions(DEFAULT_MEMBER_ID, "offer-1"),
		).toHaveLength(3);
		await store.saveDecision(
			decisionFixture(DEFAULT_MEMBER_ID, "offer-1", {
				marketStatus: "shortlisted",
				userStatus: "favorited",
			}),
		);
		const digest = await store.loadDigest(DEFAULT_MEMBER_ID);
		expect(digest.favorited).toHaveLength(1);
		expect(digest.rejectedCount).toBe(1);
		expect(digest.rejectedReasons).toEqual([
			{ value: "no parking", count: 1 },
		]);
		expect(digest.allPrices).toEqual([2200]);
		expect(digest.offerCount).toBe(1);
		expect(digest.viewedCount).toBe(1);
		expect(digest.layouts).toEqual([{ value: "apartment", count: 1 }]);
		expect(digest.bedrooms).toEqual([{ value: "2", count: 1 }]);
		expect(digest.ber).toEqual([{ value: "B", count: 1 }]);
	});

	it("records runs, dead letters, and market outcomes", async () => {
		await seedOffer(store);
		const runId = await store.startRun("daft");
		await store.finishRun(runId, {
			fetched: 1,
			normalized: 1,
			passed: 1,
			failed: 0,
			skipped: 0,
			stored: 1,
		});
		await store.recordDeadLetter({
			runId,
			provider: "daft",
			payload: { bad: true },
			error: "invalid",
			receivedAt: "2026-10-04T00:00:00.000Z",
		});
		await store.saveDecision(
			decisionFixture(DEFAULT_MEMBER_ID, "offer-1", {
				marketStatus: "shortlisted",
			}),
		);
		const closed = {
			...decisionFixture(DEFAULT_MEMBER_ID, "offer-1", {
				marketStatus: "gone" as const,
			}),
		};
		const offer = await store.findOffer("offer-1");
		expect(offer).not.toBeNull();
		await store.recordMarketOutcome({
			offer: offer!,
			decisions: [closed],
			event: {
				outcome: "gone",
				observedAt: "2026-10-06T00:00:00.000Z",
				runId,
			},
		});
		expect(await store.hasMarketOutcome("offer-1")).toBe(true);
		expect(await store.hasMarketOutcome("offer-2")).toBe(false);
		expect(
			(await store.findDecision(DEFAULT_MEMBER_ID, "offer-1"))
				?.marketStatus,
		).toBe("gone");
		const client = await new Client({
			connectionString: testUrl,
		}).connect();
		try {
			const runs = await client.query(
				"SELECT stats FROM runs WHERE run_id = $1",
				[runId],
			);
			expect(JSON.parse(runs.rows[0].stats as string).stored).toBe(1);
			const dead = await client.query(
				"SELECT COUNT(*)::int AS count FROM dead_letter",
			);
			expect(dead.rows[0].count).toBe(1);
			const events = await client.query(
				"SELECT outcome FROM market_events",
			);
			expect(events.rows).toEqual([{ outcome: "gone" }]);
		} finally {
			await client.end();
		}
	});

	it("runs scan, feed fill, judgment, queue, and digest over the adapter", async () => {
		const clock: ClockPort = { now: () => "2026-10-04T00:00:00.000Z" };
		const events: EventBus = { on() {}, async emit() {} };
		const filters: FilterStage[] = [
			{ filter: budgetFilter, missing: "fail" },
		];
		const profile = profileFixture();
		await store.writeMemberProfile(DEFAULT_MEMBER_ID, profile);
		const provider: ProviderPort = {
			id: "fake",
			country: "ie",
			markets: ["rent"],
			async *fetch() {
				yield listingFixture("a", 2000);
				yield listingFixture("b", 5000);
			},
		};
		const scanned = await scan({
			providers: [provider],
			events,
			store,
			pack: irelandPack,
			clock,
			poolProfile: profile,
			members: [{ memberId: DEFAULT_MEMBER_ID, profile }],
			filters,
		});
		expect(scanned).toEqual({ fetched: 2, stored: 2, deadLettered: 0 });
		expect(
			await getFeedStatus({ store, memberId: DEFAULT_MEMBER_ID }),
		).toEqual({
			total: 1,
			unjudged: 1,
			judged: 0,
		});
		const emptied = await emptyFeed({ store, memberId: DEFAULT_MEMBER_ID });
		expect(emptied.total).toBe(0);
		const filled = await fillFeed({
			store,
			events,
			profile: { ...profile, feed: { target: 10, batch: 10 } },
			filters,
			memberId: DEFAULT_MEMBER_ID,
		});
		expect(filled.added).toBe(1);
		const queue = await listQueue({
			store,
			memberId: DEFAULT_MEMBER_ID,
			input: { status: "to-evaluate", limit: 10 },
		});
		expect(queue.offers).toHaveLength(1);
		const offerId = queue.offers[0]?.id ?? "";
		await setVerdict({
			store,
			clock,
			events,
			memberId: DEFAULT_MEMBER_ID,
			offerId,
			input: {
				tier: "triage",
				verdict: "screened",
				reason: "fits the budget",
			},
		});
		const judged = await listQueue({
			store,
			memberId: DEFAULT_MEMBER_ID,
			input: { status: "screened", limit: 10 },
		});
		expect(judged.offers.map((offer) => offer.id)).toEqual([offerId]);
		const digest = await buildDigest({
			store,
			clock,
			profile,
			memberId: DEFAULT_MEMBER_ID,
		});
		expect(digest.stats.seen).toEqual({ viewed: 0, total: 1 });
	});
});
