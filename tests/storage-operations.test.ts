import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import type { Analysis, Interaction } from "../src/core/domain/analysis.js";
import type { Decision } from "../src/core/domain/decision.js";
import type { Dwelling } from "../src/core/domain/dwelling.js";
import { DEFAULT_MEMBER_ID } from "../src/core/domain/member.js";
import type { Offer } from "../src/core/domain/offer.js";
import {
	closeStore,
	createSqliteStore,
	openStore,
} from "../src/adapters/secondary/storage/sqlite/store.js";
import { interact } from "../src/core/services/interaction.service.js";
import { listQueue } from "../src/core/services/queue.service.js";

let cleanups: Array<() => void> = [];
afterEach(() => {
	for (const cleanup of cleanups) cleanup();
	cleanups = [];
});

const MEMBER = DEFAULT_MEMBER_ID;

function testStore(): {
	database: Database.Database;
	store: ReturnType<typeof createSqliteStore>;
} {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "housing-ops-"));
	const database = openStore(path.join(root, "housing.db"));
	cleanups.push(() => {
		closeStore(database);
		fs.rmSync(root, { recursive: true, force: true });
	});
	return { database, store: createSqliteStore(database) };
}

function dwellingFixture(): Dwelling {
	return {
		id: "dw-1",
		addressKey: "12 main street dublin 8|d08ab12",
		address: { freeText: "12 Main Street, Dublin 8" },
		size: { value: 85, unit: "m2" },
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
}

async function seedFeed(
	store: ReturnType<typeof createSqliteStore>,
): Promise<void> {
	await seed(store);
	await store.addToFeed({
		memberId: MEMBER,
		offerId: "offer-1",
		addedAt: "2026-10-04T00:00:00.000Z",
		state: "to-evaluate",
	});
}

describe("batch reads", () => {
	it("lists stored offers with their dwelling and without versions", async () => {
		const { store } = testStore();
		await seed(store);
		const details = await store.listStoredOffers(10);
		expect(details).toHaveLength(1);
		expect(details[0]?.offer.id).toBe("offer-1");
		expect(details[0]?.dwelling.id).toBe("dw-1");
		expect("versions" in (details[0]?.offer ?? {})).toBe(false);
	});

	it("finds many offers by id with their versions", async () => {
		const { store } = testStore();
		await seed(store);
		await store.saveOffer({
			...offerFixture(),
			id: "offer-2",
			listingId: "def",
		});
		const offers = await store.findOffers([
			"offer-1",
			"offer-2",
			"missing",
		]);
		expect(offers.map((offer) => offer.id).sort()).toEqual([
			"offer-1",
			"offer-2",
		]);
		expect(offers[0]?.versions).toEqual([]);
		expect(await store.findOffers([])).toEqual([]);
	});
});

describe("queue", () => {
	it("returns compact rows for the to-evaluate view", async () => {
		const { store } = testStore();
		await seedFeed(store);
		const queue = await store.listQueue(MEMBER, {
			view: "to-evaluate",
			limit: 10,
		});
		expect(queue).toHaveLength(1);
		expect(queue[0]).toMatchObject({
			id: "offer-1",
			provider: "daft",
			price: { amount: 2200, currency: "EUR" },
			addressShort: "12 Main Street, Dublin 8",
			bedrooms: 2,
			sizeM2: 85,
			layout: "apartment",
			userStatus: "none",
		});
		expect(queue[0]?.marketStatus).toBeUndefined();
		expect(
			await store.listQueue(MEMBER, { view: "screened", limit: 10 }),
		).toEqual([]);
	});
	it("lists judged decisions by market status", async () => {
		const { store } = testStore();
		await seed(store);
		const decision: Decision = {
			memberId: MEMBER,
			offerId: "offer-1",
			marketStatus: "screened",
			userStatus: "favorited",
		};
		await store.saveDecision(decision);
		const queue = await store.listQueue(MEMBER, {
			view: "screened",
			limit: 10,
		});
		expect(queue).toHaveLength(1);
		expect(queue[0]).toMatchObject({
			id: "offer-1",
			marketStatus: "screened",
			userStatus: "favorited",
		});
	});
	it("counts offers by view", async () => {
		const { store } = testStore();
		await seedFeed(store);
		await store.saveDecision({
			memberId: MEMBER,
			offerId: "offer-1",
			marketStatus: "screened",
			userStatus: "none",
		});
		expect(await store.countQueue(MEMBER, "to-evaluate")).toBe(0);
		expect(await store.countQueue(MEMBER, "screened")).toBe(1);
	});
	it("lists a page through the service with a total", async () => {
		const { store } = testStore();
		await seedFeed(store);
		const page = await listQueue({
			store,
			memberId: MEMBER,
			input: { status: "to-evaluate", limit: 10 },
		});
		expect(page.offers).toHaveLength(1);
		expect(page.total).toBe(1);
	});
	it("keeps a reacted but unjudged offer in the to-evaluate view", async () => {
		const { store } = testStore();
		await seedFeed(store);
		await store.saveDecision({
			memberId: MEMBER,
			offerId: "offer-1",
			userStatus: "favorited",
		});
		const queue = await store.listQueue(MEMBER, {
			view: "to-evaluate",
			limit: 10,
		});
		expect(queue).toHaveLength(1);
		expect(queue[0]?.userStatus).toBe("favorited");
		expect(await store.countQueue(MEMBER, "to-evaluate")).toBe(1);
	});
	it("excludes judged offers from the to-evaluate view", async () => {
		const { store } = testStore();
		await seedFeed(store);
		await store.saveDecision({
			memberId: MEMBER,
			offerId: "offer-1",
			marketStatus: "screened",
			userStatus: "none",
		});
		expect(await store.countQueue(MEMBER, "to-evaluate")).toBe(0);
		expect(
			await store.listQueue(MEMBER, {
				view: "to-evaluate",
				limit: 10,
			}),
		).toEqual([]);
	});
});

describe("matches", () => {
	it("matches an offer only while two members like it", async () => {
		const { store } = testStore();
		await seed(store);
		await store.saveOffer({
			...offerFixture(),
			id: "offer-2",
			listingId: "def",
		});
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
});

describe("digest", () => {
	it("lists the liked offers from the latest like to the first", async () => {
		const { store } = testStore();
		await seed(store);
		await store.saveOffer({
			...offerFixture(),
			id: "offer-2",
			listingId: "def",
			fetchedAt: "2026-10-04T12:00:00.000Z",
		});
		const react = (
			day: string,
			memberId: string,
			offerId: string,
			action: Interaction["action"],
		) =>
			interact({
				store,
				clock: {
					now: () =>
						`2026-10-${day.includes("T") ? `${day}:00` : `${day}T00:00`}:00.000Z`,
				},
				memberId,
				offerId,
				input: { action },
			});
		const liked = async () =>
			(await store.loadDigest(MEMBER)).favorited.map(({ id }) => id);

		await react("05", MEMBER, "offer-2", "favorited");
		await react("06", MEMBER, "offer-1", "favorited");
		expect(await liked()).toEqual(["offer-1", "offer-2"]);

		await react("07", MEMBER, "offer-2", "viewed");
		await react("08", MEMBER, "offer-2", "favorited");
		expect(await liked()).toEqual(["offer-2", "offer-1"]);

		// A star is a like that is also a favourite; a plain like later is not one.
		const starred = async () => {
			const data = await store.loadDigest(MEMBER);
			return data.favorited
				.map(({ id }) => id)
				.filter((id) => data.starredIds.includes(id));
		};
		expect(await starred()).toEqual([]);
		await react("08T01", MEMBER, "offer-1", "starred");
		expect(await starred()).toEqual(["offer-1"]);
		await react("08T02", MEMBER, "offer-1", "viewed");
		expect(await starred()).toEqual([]);
		await react("08T03", MEMBER, "offer-1", "favorited");
		expect(await starred()).toEqual([]);
		// Back to the order the lines below expect.
		await react("08T04", MEMBER, "offer-2", "favorited");

		// What somebody else likes does not move my list.
		await store.saveInvite({
			email: "bob@example.com",
			role: "member",
			createdAt: "2026-10-04T00:00:00.000Z",
		});
		const bob = await store.resolveMemberIdentity(
			{ subject: "bob", email: "bob@example.com", name: "bob" },
			"2026-10-04T00:00:00.000Z",
		);
		await react("09", bob?.id ?? "", "offer-1", "favorited");
		expect(await liked()).toEqual(["offer-2", "offer-1"]);
	});
});

describe("verdicts and analyses", () => {
	it("records a filter verdict", async () => {
		const { database, store } = testStore();
		await seed(store);
		await store.recordVerdict("offer-1", "run-1", {
			filterId: "budget",
			outcome: "pass",
			reason: "",
		});
		const rows: unknown[] = database
			.prepare("SELECT * FROM verdicts")
			.all();
		expect(rows).toHaveLength(1);
	});
	it("appends a member's analysis and interaction on the offer", async () => {
		const { store } = testStore();
		await seed(store);
		const analysis: Analysis = {
			id: "an-1",
			memberId: MEMBER,
			offerId: "offer-1",
			tier: "triage",
			verdict: "shortlist",
			reason: "good value",
			pros: ["bright"],
			cons: [],
			author: "agent",
			createdAt: "2026-10-04T01:00:00.000Z",
		};
		const interaction: Interaction = {
			id: "in-1",
			memberId: MEMBER,
			offerId: "offer-1",
			action: "favorited",
			createdAt: "2026-10-04T02:00:00.000Z",
		};
		await store.recordAnalysis(analysis);
		await store.recordInteraction(interaction);
		expect(await store.listAnalyses(MEMBER, "offer-1")).toEqual([analysis]);
		expect(await store.listInteractions(MEMBER, "offer-1")).toEqual([
			interaction,
		]);
	});
});

describe("runs", () => {
	it("opens and closes a run with stats", async () => {
		const { database, store } = testStore();
		const runId = await store.startRun("daft");
		await store.finishRun(runId, {
			fetched: 10,
			normalized: 9,
			passed: 4,
			failed: 5,
			skipped: 0,
			stored: 9,
		});
		const row = database
			.prepare("SELECT finished_at, stats FROM runs WHERE run_id = ?")
			.get(runId);
		expect(row).toMatchObject({
			stats: JSON.stringify({
				fetched: 10,
				normalized: 9,
				passed: 4,
				failed: 5,
				skipped: 0,
				stored: 9,
			}),
		});
	});
});
