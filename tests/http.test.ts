import fs from "node:fs";
import type { Server } from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { devHeaderAuthenticator } from "../src/adapters/primary/http/auth.js";
import { createHttpServer } from "../src/adapters/primary/http/server.js";
import type { Result } from "../src/adapters/primary/shared/result.js";
import { readApiResponse, type ApiResponse } from "./api-response.js";
import { createApplication } from "../src/bundled.js";
import type { InitInput } from "../src/core/schemas/init.js";

const bootstrap: InitInput = {
	instance: {
		version: 1,
		name: "Home",
		country: "ie",
		market: "rent",
		interfaces: ["http", "cli"],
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

let roots: string[] = [];
let servers: Server[] = [];

afterEach(async () => {
	for (const server of servers)
		await new Promise<void>((resolve) => server.close(() => resolve()));
	servers = [];
	for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
	roots = [];
});

async function startServer(): Promise<string> {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "housing-ops-http-"));
	roots.push(root);
	const initial = await createApplication(root, "http");
	await initial.init({ input: bootstrap, force: false });
	const app = await createApplication(root, "http");
	const server = createHttpServer(app, {
		auth: devHeaderAuthenticator,
		log: () => {},
	});
	servers.push(server);
	await new Promise<void>((resolve) =>
		server.listen(0, "127.0.0.1", resolve),
	);
	const address = server.address();
	if (address === null || typeof address === "string")
		throw new Error("server did not bind a port");
	return `http://127.0.0.1:${address.port}`;
}

interface RequestOptions {
	member?: string;
	role?: string;
	body?: unknown;
}

async function api<T>(
	base: string,
	method: string,
	route: string,
	options: RequestOptions = {},
): Promise<ApiResponse<T>> {
	const headers: Record<string, string> = {};
	if (options.member !== undefined)
		headers["x-housing-ops-member"] = options.member;
	if (options.role !== undefined)
		headers["x-housing-ops-role"] = options.role;
	let body: string | undefined;
	if (options.body !== undefined) {
		headers["content-type"] = "application/json";
		body =
			typeof options.body === "string"
				? options.body
				: JSON.stringify(options.body);
	}
	const response = await fetch(`${base}${route}`, {
		method,
		headers,
		body,
	});
	return readApiResponse<T>(response);
}

const LOCAL = { member: "local", role: "admin" };
const BOB = { member: "bob", role: "member" };

describe("http adapter", () => {
	it("serves public health and version", async () => {
		const base = await startServer();
		const health = await api<{ status: string }>(base, "GET", "/health");
		expect(health.status).toBe(200);
		expect(health.result).toMatchObject({
			ok: true,
			data: { status: "ok" },
		});
		const version = await api<{ api: number }>(base, "GET", "/version");
		expect(version.result).toMatchObject({ ok: true, data: { api: 2 } });
	});

	it("requires identity and enforces the admin role", async () => {
		const base = await startServer();
		const anonymous = await api(base, "GET", "/me/feed");
		expect(anonymous.status).toBe(401);
		expect(anonymous.result).toMatchObject({
			ok: false,
			error: { code: "UNAUTHENTICATED" },
		});
		const badRole = await api(base, "GET", "/me/feed", {
			member: "bob",
			role: "owner",
		});
		expect(badRole.status).toBe(401);
		const forbidden = await api(base, "GET", "/admin/config", BOB);
		expect(forbidden.status).toBe(403);
		expect(forbidden.result).toMatchObject({
			ok: false,
			error: { code: "FORBIDDEN" },
		});
	});

	it("scopes member routes to the authenticated member", async () => {
		const base = await startServer();
		const local = await api<{ path: string | null }>(
			base,
			"GET",
			"/me/profile",
			LOCAL,
		);
		expect(local.result.ok).toBe(true);
		const bob = await api(base, "GET", "/me/profile", BOB);
		expect(bob.status).toBe(404);
		expect(bob.result).toMatchObject({
			ok: false,
			error: { code: "PROFILE_NOT_FOUND" },
		});
	});

	it("keeps the member's place and refuses one off the globe", async () => {
		const base = await startServer();
		const put = (value: unknown) =>
			api(base, "PUT", "/me/profile", {
				...LOCAL,
				body: { path: "place", value },
			});
		const place = { name: "Work", lat: 53.35, lng: -6.26 };
		expect((await put(place)).status).toBe(200);
		expect((await put({ lat: 91, lng: 0 })).result.ok).toBe(false);
		const read = () => api(base, "GET", "/me/profile?path=place", LOCAL);
		expect((await read()).result).toMatchObject({ data: { value: place } });
		expect((await put(null)).status).toBe(200);
		expect((await read()).result).toMatchObject({ data: { value: null } });
	});

	it("drives the member loop over HTTP", async () => {
		const base = await startServer();
		const updated = await api<{ path: string; value: unknown }>(
			base,
			"PUT",
			"/me/profile",
			{ ...LOCAL, body: { path: "budget.max", value: 2500 } },
		);
		expect(updated.status).toBe(200);
		expect(updated.result).toMatchObject({
			ok: true,
			data: { path: "budget.max", value: 2500 },
		});
		const read = await api<{ value: unknown }>(
			base,
			"GET",
			"/me/profile?path=budget.max",
			LOCAL,
		);
		expect(read.result).toMatchObject({
			ok: true,
			data: { value: 2500 },
		});
		const feed = await api<{ total: number }>(
			base,
			"GET",
			"/me/feed",
			LOCAL,
		);
		expect(feed.result).toMatchObject({
			ok: true,
			data: { total: 0, unjudged: 0, judged: 0 },
		});
		const filled = await api<{ added: number }>(
			base,
			"POST",
			"/me/feed/fill",
			LOCAL,
		);
		expect(filled.result).toMatchObject({ ok: true, data: { added: 0 } });
		const emptied = await api<{ total: number }>(
			base,
			"DELETE",
			"/me/feed",
			LOCAL,
		);
		expect(emptied.result).toMatchObject({
			ok: true,
			data: { total: 0 },
		});
		const queue = await api<{ offers: unknown[]; total: number }>(
			base,
			"GET",
			"/me/queue?status=to-evaluate&limit=5",
			LOCAL,
		);
		expect(queue.result).toMatchObject({
			ok: true,
			data: { offers: [], total: 0 },
		});
		const digest = await api<{ generatedAt: string }>(
			base,
			"GET",
			"/me/digest",
			LOCAL,
		);
		expect(digest.result.ok).toBe(true);
		const published = await api<{ event: string; published: number }>(
			base,
			"POST",
			"/me/publish-now",
			{ ...LOCAL, body: { event: "offer.passed", limit: 5 } },
		);
		expect(published.result).toMatchObject({
			ok: true,
			data: { event: "offer.passed", published: 0 },
		});
		const missingOffer = await api(
			base,
			"GET",
			"/me/offers/missing",
			LOCAL,
		);
		expect(missingOffer.status).toBe(404);
		expect(missingOffer.result).toMatchObject({
			ok: false,
			error: { code: "OFFER_NOT_FOUND" },
		});
	});

	it("validates request bodies and query parameters", async () => {
		const base = await startServer();
		const invalidJson = await api(base, "PUT", "/me/profile", {
			...LOCAL,
			body: "{not json",
		});
		expect(invalidJson.status).toBe(400);
		expect(invalidJson.result).toMatchObject({
			ok: false,
			error: { code: "VALIDATION" },
		});
		const invalidVerdict = await api(
			base,
			"POST",
			"/me/offers/offer-1/verdict",
			{ ...LOCAL, body: { tier: "triage" } },
		);
		expect(invalidVerdict.status).toBe(400);
		expect(invalidVerdict.result).toMatchObject({
			ok: false,
			error: { code: "VALIDATION" },
		});
		const invalidQueue = await api(
			base,
			"GET",
			"/me/queue?limit=nope",
			LOCAL,
		);
		expect(invalidQueue.status).toBe(400);
		expect(invalidQueue.result).toMatchObject({
			ok: false,
			error: { code: "VALIDATION" },
		});
	});

	it("serves the admin surface", async () => {
		const base = await startServer();
		const config = await api<{ pipeline: unknown }>(
			base,
			"GET",
			"/admin/config",
			LOCAL,
		);
		expect(config.result.ok).toBe(true);
		const replaced = await api(base, "PUT", "/admin/config", {
			...LOCAL,
			body: bootstrap.config,
		});
		expect(replaced.result.ok).toBe(true);
		const validate = await api<{ findings: Array<{ ok: boolean }> }>(
			base,
			"GET",
			"/admin/validate",
			LOCAL,
		);
		expect(
			validate.result.ok &&
				validate.result.data.findings.every((finding) => finding.ok),
		).toBe(true);
		const providers = await api<unknown[]>(
			base,
			"GET",
			"/admin/providers",
			LOCAL,
		);
		expect(providers.result).toMatchObject({ ok: true, data: [] });
		const filters = await api<Array<{ id: string }>>(
			base,
			"GET",
			"/admin/filters",
			LOCAL,
		);
		expect(
			filters.result.ok &&
				filters.result.data.some((filter) => filter.id === "budget"),
		).toBe(true);
		const check = await api<{ evaluated: number }>(
			base,
			"POST",
			"/admin/filters/budget/check",
			LOCAL,
		);
		expect(check.result).toMatchObject({
			ok: true,
			data: { evaluated: 0 },
		});
		const providerTest = await api(
			base,
			"POST",
			"/admin/providers/missing/test",
			LOCAL,
		);
		expect(providerTest.status).toBe(404);
		expect(providerTest.result).toMatchObject({
			ok: false,
			error: { code: "PROVIDER_NOT_FOUND" },
		});
		const scan = await api<{
			fetched: number;
			stored: number;
			deadLettered: number;
		}>(base, "POST", "/admin/scan", { ...LOCAL, body: {} });
		expect(scan.result).toMatchObject({
			ok: true,
			data: { fetched: 0, stored: 0, deadLettered: 0 },
		});
	});

	it("returns route, method, and profile errors with the right status", async () => {
		const base = await startServer();
		const missingRoute = await api(base, "GET", "/no/such/route", LOCAL);
		expect(missingRoute.status).toBe(404);
		expect(missingRoute.result).toMatchObject({
			ok: false,
			error: { code: "ROUTE_NOT_FOUND" },
		});
		const wrongMethod = await api(base, "POST", "/me/feed", LOCAL);
		expect(wrongMethod.status).toBe(405);
		expect(wrongMethod.result).toMatchObject({
			ok: false,
			error: { code: "METHOD_NOT_ALLOWED" },
		});
		const badPath = await api(
			base,
			"GET",
			"/me/profile?path=budget.nope",
			LOCAL,
		);
		expect(badPath.status).toBe(404);
		expect(badPath.result).toMatchObject({
			ok: false,
			error: { code: "PROFILE_PATH_NOT_FOUND" },
		});
	});
});
