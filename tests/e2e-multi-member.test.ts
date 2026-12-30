import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createHttpServer } from "../src/adapters/primary/http/server.js";
import { createKeycloakAuth } from "../src/adapters/primary/http/keycloak/auth.js";
import type { Result } from "../src/adapters/primary/shared/result.js";
import { readApiResponse } from "./api-response.js";
import { createApplication } from "../src/bundled.js";
import type {
	ApplicationPort,
	MatchesResult,
} from "../src/core/ports/application.port.js";
import type { Config } from "../src/core/schemas/config.js";
import type { InitInput } from "../src/core/schemas/init.js";
import { startFakeIdp, TEST_CLIENT_ID, type FakeIdp } from "./fake-oidc.js";

let cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
	for (const cleanup of [...cleanups].reverse()) await cleanup();
	cleanups = [];
});

interface Session {
	cookie: string;
}

interface TestStack {
	base: string;
	app: ApplicationPort;
	idp: FakeIdp;
}

const LISTINGS_SCRIPT = `
const listings = [
	{ listing_id: "cheap", url: "https://example.invalid/cheap", market: "rent",
		price: { amount: 1200, currency: "EUR", period: "month" },
		address_text: "1 Cheap Street, Dublin 8", extra: { ber: "B", eircode: "D08AAAA" } },
	{ listing_id: "mid", url: "https://example.invalid/mid", market: "rent",
		price: { amount: 1800, currency: "EUR", period: "month" },
		address_text: "2 Mid Street, Dublin 8", extra: { ber: "B", eircode: "D08BBBB" } },
	{ listing_id: "expensive", url: "https://example.invalid/expensive", market: "rent",
		price: { amount: 3000, currency: "EUR", period: "month" },
		address_text: "3 Expensive Street, Dublin 8", extra: { ber: "A", eircode: "D08CCCC" } },
];
for (const listing of listings) console.log(JSON.stringify(listing));
`;

function bootstrap(): InitInput {
	return {
		instance: {
			version: 1,
			name: "Home",
			country: "ie",
			market: "rent",
			interfaces: ["http"],
			auth: {
				issuer: "",
				clientId: TEST_CLIENT_ID,
				audience: TEST_CLIENT_ID,
			},
		},
		profile: {
			market: "rent",
			country: "ie",
			budget: { max: 2200, currency: "EUR" },
			areas: ["Dublin 8"],
			gate: true,
			recheckHours: 48,
		},
		config: {
			pipeline: {
				version: 1,
				filters: [{ id: "budget", enabled: true, missing: "skip" }],
			},
			providers: { version: 1, providers: [] },
			publishers: { version: 1, publishers: [] },
		},
	};
}

async function startStack(): Promise<TestStack> {
	const idp = await startFakeIdp();
	cleanups.push(() => idp.close());
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "housing-ops-e2e-"));
	cleanups.push(() => fs.rmSync(root, { recursive: true, force: true }));
	const input = bootstrap();
	input.instance.auth = {
		issuer: idp.url,
		clientId: TEST_CLIENT_ID,
		audience: TEST_CLIENT_ID,
	};
	const initial = await createApplication(root, "http");
	await initial.init({ input, force: false });
	const app = await createApplication(root, "http");
	await app.inviteMember({ email: "alice@example.com", role: "member" });
	await app.inviteMember({ email: "bob@example.com", role: "member" });
	await app.inviteMember({ email: "admin@example.com", role: "admin" });
	const keycloakOptions = {
		issuer: idp.url,
		clientId: TEST_CLIENT_ID,
		audience: TEST_CLIENT_ID,
		publicUrl: "http://127.0.0.1:0",
		app,
		log: () => {},
	};
	const keycloak = createKeycloakAuth(keycloakOptions);
	const server = createHttpServer(app, {
		auth: keycloak,
		authFlow: keycloak,
		log: () => {},
	});
	cleanups.push(
		() => new Promise<void>((resolve) => server.close(() => resolve())),
	);
	await new Promise<void>((resolve) =>
		server.listen(0, "127.0.0.1", resolve),
	);
	const address = server.address();
	if (address === null || typeof address === "string")
		throw new Error("http server did not bind");
	const base = `http://127.0.0.1:${address.port}`;
	keycloakOptions.publicUrl = base;
	return { base, app, idp };
}

let codeCounter = 0;

async function login(
	stack: TestStack,
	claims: { sub: string; email: string; name?: string },
): Promise<Session> {
	const start = await fetch(`${stack.base}/auth/login?returnTo=/`, {
		redirect: "manual",
	});
	const authorize = new URL(start.headers.get("location") ?? "");
	const state = authorize.searchParams.get("state") ?? "";
	const code = `code-${(codeCounter += 1)}`;
	stack.idp.registerCode(code, {
		nonce: authorize.searchParams.get("nonce") ?? "",
		codeChallenge: authorize.searchParams.get("code_challenge") ?? "",
		redirectUri: authorize.searchParams.get("redirect_uri") ?? "",
		claims,
	});
	const callback = await fetch(
		`${stack.base}/auth/callback?code=${code}&state=${encodeURIComponent(state)}`,
		{ redirect: "manual" },
	);
	if (callback.status !== 302)
		throw new Error(`login failed: ${callback.status}`);
	const setCookie = callback.headers.get("set-cookie") ?? "";
	return { cookie: setCookie.split(";")[0] ?? "" };
}

interface RequestOptions {
	session?: Session;
	body?: unknown;
}

async function api<T>(
	base: string,
	method: string,
	route: string,
	options: RequestOptions = {},
): Promise<{ status: number; result: Result<T> }> {
	const headers: Record<string, string> = {};
	if (options.session !== undefined)
		headers["cookie"] = options.session.cookie;
	let body: string | undefined;
	if (options.body !== undefined) {
		headers["content-type"] = "application/json";
		body = JSON.stringify(options.body);
	}
	const response = await fetch(`${base}${route}`, {
		method,
		headers,
		body,
		redirect: "manual",
	});
	const parsed = await readApiResponse<T>(response);
	return { status: parsed.status, result: parsed.result };
}

function memberProfile(max: number) {
	return {
		market: "rent",
		country: "ie",
		budget: { max, currency: "EUR" },
		areas: ["Dublin 8"],
		gate: true,
		recheckHours: 48,
	};
}

describe("multi-member end to end through the HTTP API", () => {
	it("two members sign in, get independent feeds, and judge independently over one pool", async () => {
		const stack = await startStack();
		const alice = await login(stack, {
			sub: "kc-alice",
			email: "alice@example.com",
			name: "Alice",
		});
		const bob = await login(stack, {
			sub: "kc-bob",
			email: "bob@example.com",
			name: "Bob",
		});
		const admin = await login(stack, {
			sub: "kc-admin",
			email: "admin@example.com",
			name: "Admin",
		});

		const aliceProfile = await api(stack.base, "POST", "/me/profile", {
			session: alice,
			body: memberProfile(2200),
		});
		expect(aliceProfile.status).toBe(200);
		expect(aliceProfile.result.ok).toBe(true);
		const bobProfile = await api(stack.base, "POST", "/me/profile", {
			session: bob,
			body: memberProfile(1500),
		});
		expect(bobProfile.result.ok).toBe(true);
		const duplicate = await api(stack.base, "POST", "/me/profile", {
			session: alice,
			body: memberProfile(2000),
		});
		expect(duplicate.status).toBe(409);
		expect(duplicate.result).toMatchObject({
			ok: false,
			error: { code: "PROFILE_EXISTS" },
		});

		const current = await api<Config>(stack.base, "GET", "/admin/config", {
			session: admin,
		});
		if (!current.result.ok) throw new Error("admin cannot read config");
		const config: Config = {
			...current.result.data,
			providers: {
				version: 1,
				providers: [
					{
						id: "fake",
						type: "process",
						country: "ie",
						markets: ["rent"],
						enabled: true,
						command: process.execPath,
						args: ["-e", LISTINGS_SCRIPT],
						env: {},
						output: "jsonl",
					},
				],
			},
		};
		const saved = await api(stack.base, "PUT", "/admin/config", {
			session: admin,
			body: config,
		});
		expect(saved.result.ok).toBe(true);

		const scanned = await api<{
			fetched: number;
			stored: number;
			deadLettered: number;
		}>(stack.base, "POST", "/admin/scan", {
			session: admin,
			body: { providerId: "fake" },
		});
		expect(scanned.result).toMatchObject({
			ok: true,
			data: { fetched: 3, stored: 3, deadLettered: 0 },
		});

		const aliceFeed = await api<{ total: number; unjudged: number }>(
			stack.base,
			"GET",
			"/me/feed",
			{ session: alice },
		);
		expect(aliceFeed.result).toMatchObject({
			ok: true,
			data: { total: 2, unjudged: 2, judged: 0 },
		});
		const bobFeed = await api<{ total: number; unjudged: number }>(
			stack.base,
			"GET",
			"/me/feed",
			{ session: bob },
		);
		expect(bobFeed.result).toMatchObject({
			ok: true,
			data: { total: 1, unjudged: 1, judged: 0 },
		});

		const aliceQueue = await api<{
			offers: Array<{ id: string; price: { amount: number } }>;
			total: number;
		}>(stack.base, "GET", "/me/queue?status=to-evaluate&limit=10", {
			session: alice,
		});
		const bobQueue = await api<{
			offers: Array<{ id: string; price: { amount: number } }>;
			total: number;
		}>(stack.base, "GET", "/me/queue?status=to-evaluate&limit=10", {
			session: bob,
		});
		if (!aliceQueue.result.ok || !bobQueue.result.ok)
			throw new Error("queue failed");
		expect(
			aliceQueue.result.data.offers
				.map((offer) => offer.price.amount)
				.sort((a, b) => a - b),
		).toEqual([1200, 1800]);
		expect(
			bobQueue.result.data.offers.map((offer) => offer.price.amount),
		).toEqual([1200]);
		const cheapId = bobQueue.result.data.offers[0]?.id ?? "";

		const verdict = await api(
			stack.base,
			"POST",
			`/me/offers/${cheapId}/verdict`,
			{
				session: alice,
				body: {
					tier: "triage",
					verdict: "screened",
					reason: "fits the budget",
				},
			},
		);
		expect(verdict.result.ok).toBe(true);
		const aliceScreened = await api<{ offers: Array<{ id: string }> }>(
			stack.base,
			"GET",
			"/me/queue?status=screened&limit=10",
			{ session: alice },
		);
		expect(aliceScreened.result).toMatchObject({
			ok: true,
			data: { offers: [{ id: cheapId }], total: 1 },
		});
		const bobScreened = await api<{ offers: unknown[]; total: number }>(
			stack.base,
			"GET",
			"/me/queue?status=screened&limit=10",
			{ session: bob },
		);
		expect(bobScreened.result).toMatchObject({
			ok: true,
			data: { offers: [], total: 0 },
		});

		const reaction = await api<{ userStatus: string }>(
			stack.base,
			"POST",
			`/me/offers/${cheapId}/interactions`,
			{ session: bob, body: { action: "favorited" } },
		);
		expect(reaction.result).toMatchObject({
			ok: true,
			data: { userStatus: "favorited" },
		});
		const matchesOf = async (session: Session) => {
			const { result } = await api<MatchesResult>(
				stack.base,
				"GET",
				"/me/matches",
				{ session },
			);
			if (!result.ok) throw new Error("matches failed");
			return result.data.matches;
		};
		expect(await matchesOf(alice)).toEqual([]);

		const aliceOffer = await api<{
			decision?: { marketStatus?: string; userStatus: string };
		}>(stack.base, "GET", `/me/offers/${cheapId}`, { session: alice });
		expect(aliceOffer.result).toMatchObject({
			ok: true,
			data: {
				decision: {
					marketStatus: "screened",
					userStatus: "none",
				},
			},
		});
		const bobOffer = await api<{
			decision?: { marketStatus?: string; userStatus: string };
		}>(stack.base, "GET", `/me/offers/${cheapId}`, { session: bob });
		if (!bobOffer.result.ok) throw new Error("bob offer failed");
		expect(bobOffer.result.data.decision).toMatchObject({
			userStatus: "favorited",
		});
		expect(bobOffer.result.data.decision?.marketStatus).toBeUndefined();

		const aliceAfter = await api<{ unjudged: number; judged: number }>(
			stack.base,
			"GET",
			"/me/feed",
			{ session: alice },
		);
		expect(aliceAfter.result).toMatchObject({
			ok: true,
			data: { unjudged: 1, judged: 1 },
		});
		const bobAfter = await api<{ unjudged: number; judged: number }>(
			stack.base,
			"GET",
			"/me/feed",
			{ session: bob },
		);
		expect(bobAfter.result).toMatchObject({
			ok: true,
			data: { unjudged: 1, judged: 0 },
		});

		await api(stack.base, "POST", `/me/offers/${cheapId}/interactions`, {
			session: alice,
			body: { action: "favorited" },
		});
		expect(await matchesOf(alice)).toMatchObject([
			{ offer: { id: cheapId }, likedBy: [{ name: "Bob" }] },
		]);
		expect(await matchesOf(bob)).toMatchObject([
			{ offer: { id: cheapId }, likedBy: [{ name: "Alice" }] },
		]);
		expect(await matchesOf(admin)).toEqual([]);

		const forbidden = await api(stack.base, "GET", "/admin/config", {
			session: alice,
		});
		expect(forbidden.status).toBe(403);
		const directory = await api<{
			members: Array<{ name: string; role: string }>;
			invites: unknown[];
		}>(stack.base, "GET", "/admin/members", { session: admin });
		expect(directory.result.ok).toBe(true);
		if (directory.result.ok) {
			expect(
				directory.result.data.members.some(
					(member) =>
						member.name === "Admin" && member.role === "admin",
				),
			).toBe(true);
			expect(directory.result.data.invites).toEqual([]);
		}
	});
});
