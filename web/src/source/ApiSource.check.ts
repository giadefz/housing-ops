import { afterEach, describe, expect, it } from "vitest";
import { ApiSource } from "./ApiSource";
import { ProfileMissingError } from "./HomeSource";

const originalFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = originalFetch;
});

interface Call {
	url: string;
	method: string;
	body?: string;
}

function mockFetch(
	handler: (call: Call) => { status?: number; body: unknown },
): Call[] {
	const calls: Call[] = [];
	globalThis.fetch = (async (
		input: string | URL | Request,
		init?: RequestInit,
	) => {
		const url =
			typeof input === "string"
				? input
				: input instanceof URL
					? input.href
					: input.url;
		const method = init?.method ?? "GET";
		const body = typeof init?.body === "string" ? init.body : undefined;
		const call = { url, method, body };
		calls.push(call);
		const result = handler(call);
		return new Response(JSON.stringify(result.body), {
			status: result.status ?? 200,
		});
	}) as typeof fetch;
	return calls;
}

const offerDetail = (id: string) => ({
	offer: {
		id,
		url: `https://example.invalid/${id}`,
		market: "rent",
		price: { amount: 2000, currency: "EUR", period: "month" },
		images: [],
		description: "Bright flat",
		postedAt: "2026-10-04T00:00:00.000Z",
	},
	dwelling: {
		address: {
			freeText: "12 Main Street",
			locality: "Dublin 8",
			region: "Dublin",
		},
		size: { value: 85, unit: "m2" },
		rooms: { bedrooms: 2, bathrooms: 1 },
		layout: "apartment",
		floor: 2,
		attributes: { ber: "B" },
	},
	decision: { userStatus: "none" },
});

describe("ApiSource", () => {
	it("fills the feed when empty and builds the deck from unjudged offers", async () => {
		const calls = mockFetch((call) => {
			if (call.url === "/me/feed") {
				return {
					body: {
						ok: true,
						version: 2,
						data: { total: 0, unjudged: 0, judged: 0 },
					},
				};
			}
			if (call.url === "/me/feed/fill") {
				return {
					body: {
						ok: true,
						version: 2,
						data: {
							total: 2,
							unjudged: 2,
							judged: 0,
							added: 2,
							hasMore: false,
						},
					},
				};
			}
			if (call.url.startsWith("/me/queue")) {
				return {
					body: {
						ok: true,
						version: 2,
						data: {
							offers: [
								{ id: "o1", userStatus: "none" },
								{ id: "o2", userStatus: "favorited" },
							],
							total: 2,
						},
					},
				};
			}
			if (call.url === "/me/offers/o1") {
				return {
					body: { ok: true, version: 2, data: offerDetail("o1") },
				};
			}
			throw new Error(`unexpected ${call.url}`);
		});
		const source = new ApiSource();
		const deck = await source.deck();
		expect(deck.cards).toHaveLength(1);
		const card = deck.cards[0]!;
		expect(card.home).toMatchObject({
			id: "o1",
			title: "12 Main Street",
			locality: "Dublin 8, Dublin",
			layout: "apartment",
			sizeM2: 85,
			rooms: 2,
			bathrooms: 1,
			energyClass: "B",
			price: { amount: 2000, currency: "EUR" },
		});
		expect(card.home.photos[0]?.placeholder).toBe(true);
		expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
			"GET /me/feed",
			"POST /me/feed/fill",
			"GET /me/queue?status=to-evaluate&limit=100",
			"GET /me/offers/o1",
		]);
	});

	it("reports a missing profile", async () => {
		mockFetch(() => ({
			status: 404,
			body: {
				type: "https://housing-ops.dev/problems/profile-not-found",
				title: "Not Found",
				status: 404,
				detail: "profile not initialized for member x",
				instance: "/me/feed",
				code: "PROFILE_NOT_FOUND",
			},
		}));
		await expect(new ApiSource().deck()).rejects.toBeInstanceOf(
			ProfileMissingError,
		);
	});

	it("maps votes and viewing requests to interactions", async () => {
		const calls = mockFetch(() => ({
			body: { ok: true, version: 2, data: {} },
		}));
		const source = new ApiSource();
		await source.vote("o1", "pass");
		await source.vote("o1", "like");
		await source.vote("o1", "favourite");
		await source.requestViewing("o1");
		expect(calls.map((call) => JSON.parse(call.body ?? "{}"))).toEqual([
			{ action: "rejected", reason: "Passed in the deck" },
			{ action: "favorited" },
			{ action: "favorited" },
			{ action: "viewing-requested" },
		]);
		expect(calls.every((call) => call.method === "POST")).toBe(true);
	});

	it("creates a profile with the draft fields", async () => {
		const calls = mockFetch(() => ({
			body: { ok: true, version: 2, data: { path: null, value: {} } },
		}));
		await new ApiSource().createProfile({
			market: "buy",
			country: "ie",
			budget: { max: 550000, currency: "EUR" },
			areas: ["Dublin 8"],
			gate: true,
		});
		expect(calls).toEqual([
			{
				url: "/me/profile",
				method: "POST",
				body: JSON.stringify({
					market: "buy",
					country: "ie",
					budget: { max: 550000, currency: "EUR" },
					areas: ["Dublin 8"],
					gate: true,
					recheckHours: 48,
				}),
			},
		]);
	});
});
