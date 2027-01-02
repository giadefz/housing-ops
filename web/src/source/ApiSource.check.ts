import { afterEach, describe, expect, it } from "vitest";
import type { DeckCard } from "../model/types";
import type { UiExtension } from "../model/uiExtension";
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
			"GET /me/queue?status=to-evaluate&limit=1000",
			"GET /me/queue?status=shortlisted&limit=1000",
			"GET /me/queue?status=held&limit=1000",
			"GET /me/queue?status=screened&limit=1000",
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

	const card = (judged: boolean) =>
		({ home: { id: "o1" }, judged }) as DeckCard;
	const ok = { body: { ok: true, version: 2, data: {} } };
	const sent = (calls: Call[]) =>
		calls.map(({ url, body }) => {
			const { action, verdict } = JSON.parse(body ?? "{}");
			return `${url.split("/").at(-1)} ${action ?? verdict}`;
		});

	it("records each answer and the triage it amounts to, in the order given", async () => {
		const calls = mockFetch(() => ok);
		const source = new ApiSource();
		await Promise.all([
			source.vote(card(false), "pass"),
			source.undo(card(false)),
			source.vote(card(false), "favourite"),
			source.requestViewing(card(false)),
		]);
		expect(sent(calls)).toEqual([
			"verdict reject",
			"interactions rejected",
			"verdict hold",
			"interactions viewed",
			"verdict screened",
			"interactions starred",
			"verdict screened",
			"interactions viewing-requested",
		]);
	});

	it("records no reaction when the triage did not get through", async () => {
		const calls = mockFetch((call) =>
			call.url.endsWith("/verdict")
				? { status: 503, body: { detail: "busy" } }
				: ok,
		);
		await expect(new ApiSource().vote(card(false), "like")).rejects.toThrow(
			"busy",
		);
		expect(sent(calls)).toEqual(["verdict screened"]);
	});

	it("tops the feed up before it runs dry", async () => {
		const calls = mockFetch(({ url }) => ({
			body: {
				ok: true,
				version: 2,
				data: url.startsWith("/me/queue")
					? { offers: [], total: 0 }
					: { total: 50, unjudged: 2, judged: 48 },
			},
		}));
		await new ApiSource().deck();
		expect(calls.map((call) => call.url)).toContain("/me/feed/fill");
	});

	it("leaves an agent's judgment alone", async () => {
		const calls = mockFetch(() => ok);
		await new ApiSource().vote(card(true), "like");
		expect(sent(calls)).toEqual(["interactions favorited"]);
	});

	it("takes the next vote after one that failed", async () => {
		let down = true;
		const calls = mockFetch(() =>
			down ? { status: 503, body: { detail: "busy" } } : ok,
		);
		const source = new ApiSource();
		await expect(source.vote(card(true), "like")).rejects.toThrow("busy");
		down = false;
		await source.vote(card(true), "like");
		expect(calls).toHaveLength(2);
	});

	it("reads the price moves, the last check of each rule and the agent's notes", async () => {
		const { offer, dwelling } = offerDetail("o1");
		const read = (day: string, amount: number) => ({
			fetchedAt: `2026-10-${day}`,
			price: { amount },
		});
		const analysis = (id: string, author: string, createdAt: string) => ({
			id,
			author,
			createdAt,
			verdict: "hold",
			reason: id,
			pros: [],
			cons: [],
		});
		mockFetch(() => ({
			body: {
				ok: true,
				version: 2,
				data: {
					offer: {
						...offer,
						versions: [
							read("01", 2200),
							read("02", 2200),
							read("03", 2000),
						],
					},
					dwelling,
					verdicts: [
						{
							filterId: "size",
							outcome: "skip",
							reason: "unknown",
						},
						{ filterId: "size", outcome: "pass", reason: "" },
					],
					analyses: [
						analysis("old", "agent", "2026-10-01"),
						analysis("mine", "user", "2026-10-02"),
						analysis("new", "agent", "2026-10-03"),
					],
				},
			},
		}));
		const card = await new ApiSource().home("o1");
		expect(card.home.prices).toEqual([
			{ amount: 2200, since: "2026-10-01" },
			{ amount: 2000, since: "2026-10-03" },
		]);
		expect(card.checks).toEqual([
			{ rule: "size", outcome: "pass", reason: "" },
		]);
		expect(card.notes?.map(({ id }) => id)).toEqual(["new", "old"]);
	});

	it("reads a match with who likes it and whether it left the market", async () => {
		mockFetch((call) => ({
			body: {
				ok: true,
				version: 2,
				data:
					call.url === "/me/matches"
						? {
								matches: [
									{
										offer: {
											id: "o1",
											userStatus: "favorited",
											marketStatus: "sold",
										},
										likedBy: [
											{
												name: "Anna",
												userStatus: "viewing_requested",
											},
										],
									},
								],
							}
						: offerDetail("o1"),
			},
		}));
		const [match] = await new ApiSource().matches();
		expect(match).toMatchObject({
			card: { home: { id: "o1" }, viewingRequested: false },
			likedBy: [{ name: "Anna", viewingRequested: true }],
			closed: true,
		});
	});

	it("lists every liked home from the digest", async () => {
		mockFetch((call) => {
			if (call.url === "/me/digest") {
				return {
					body: {
						ok: true,
						version: 2,
						data: {
							stats: {
								favorited: {
									count: 2,
									offers: [{ id: "o1" }, { id: "o2" }],
								},
							},
						},
					},
				};
			}
			return {
				body: {
					ok: true,
					version: 2,
					data: offerDetail(call.url.split("/").at(-1)!),
				},
			};
		});
		const cards = await new ApiSource().liked();
		expect(cards.map((card) => card.home.id)).toEqual(["o1", "o2"]);
	});

	it("starts a scan through the admin API", async () => {
		const calls = mockFetch(() => ({
			body: {
				ok: true,
				version: 2,
				data: { fetched: 10, stored: 8, deadLettered: 1 },
			},
		}));
		const result = await new ApiSource().scan();
		expect(result).toEqual({ fetched: 10, stored: 8, deadLettered: 1 });
		expect(calls).toEqual([
			{ url: "/admin/scan", method: "POST", body: "{}" },
		]);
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

	describe("buttons of the instance", () => {
		const extension: UiExtension = {
			id: "ask",
			slot: "offer-actions",
			label: "Ask",
			action: { method: "POST", path: "/me/offers/:offerId/ask" },
		};
		const listed = (body: unknown, status?: number) => {
			mockFetch(() => ({ status, body }));
			return new ApiSource().uiExtensions();
		};
		const answer = (data: unknown) => ({ ok: true, version: 2, data });

		it("are the ones the server lists, and that this app can run", async () => {
			const elsewhere = (path: string) => ({
				...extension,
				action: { ...extension.action, path },
			});
			const extensions = [
				extension,
				{ ...extension, slot: "profile" },
				elsewhere("//example.invalid/x"),
				elsewhere("https://example.invalid/x"),
			];
			expect(await listed(answer({ extensions }))).toEqual([extension]);
		});

		it("are none when the server lists none or has no answer", async () => {
			expect(await listed(answer({ extensions: [] }))).toEqual([]);
			expect(await listed({ detail: "No such route" }, 404)).toEqual([]);
			expect(await listed(null)).toEqual([]);
		});

		it("send their request for the home, and have it read again", async () => {
			const calls = mockFetch((call) => ({
				body: answer(
					call.method === "GET" ? offerDetail("a/b $&") : {},
				),
			}));
			const source = new ApiSource();
			let told = 0;
			source.subscribe(() => told++);
			await source.home("a/b $&");
			await source.runUiAction("a/b $&", extension);
			await source.runUiAction("a/b $&", {
				...extension,
				action: { ...extension.action, body: { force: true } },
			});
			await source.home("a/b $&");
			const offer = "/me/offers/a%2Fb%20%24%26";
			expect(calls).toEqual([
				{ url: offer, method: "GET", body: undefined },
				{ url: `${offer}/ask`, method: "POST", body: "{}" },
				{ url: `${offer}/ask`, method: "POST", body: '{"force":true}' },
				{ url: offer, method: "GET", body: undefined },
			]);
			expect(told).toBe(2);
		});

		it("say what the server says when it refuses", async () => {
			mockFetch(() => ({
				status: 429,
				body: { code: "AGENT_RATE_LIMITED", detail: "Try later" },
			}));
			await expect(
				new ApiSource().runUiAction("o1", extension),
			).rejects.toThrow("Try later");
		});
	});
});
