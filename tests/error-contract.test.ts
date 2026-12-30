import http from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { devHeaderAuthenticator } from "../src/adapters/primary/http/auth.js";
import { createHttpServer } from "../src/adapters/primary/http/server.js";
import { respond } from "../src/adapters/primary/http/routes/parse.js";
import type { Route } from "../src/adapters/primary/http/router.js";
import { ok } from "../src/adapters/primary/shared/result.js";
import { OfferNotFoundError } from "../src/core/errors/offer.js";
import { StorageUnavailableError } from "../src/core/errors/storage.js";
import type { ApplicationPort } from "../src/core/ports/application.port.js";
import { readApiResponse, type ProblemDetails } from "./api-response.js";

let servers: http.Server[] = [];
afterEach(async () => {
	for (const server of servers)
		await new Promise<void>((resolve) => server.close(() => resolve()));
	servers = [];
});

const schema = z.object({ path: z.string().min(1) });

function testRoutes(): Route[] {
	return [
		{
			method: "GET",
			path: "/ok",
			access: "public",
			handle: async () => ok({ hello: "world" }),
		},
		{
			method: "POST",
			path: "/invalid",
			access: "public",
			handle: (context) =>
				respond(schema, context.body, (value) =>
					Promise.resolve(value),
				),
		},
		{
			method: "GET",
			path: "/missing",
			access: "public",
			handle: async () => {
				throw new OfferNotFoundError("x");
			},
		},
		{
			method: "GET",
			path: "/busy",
			access: "public",
			handle: async () => {
				throw new StorageUnavailableError(
					Object.assign(new Error("SQLITE_BUSY"), {
						code: "SQLITE_BUSY",
					}),
				);
			},
		},
		{
			method: "GET",
			path: "/boom",
			access: "public",
			handle: async () => {
				throw new Error("secret database detail");
			},
		},
	];
}

async function startServer(): Promise<{
	base: string;
	logs: string[];
}> {
	const logs: string[] = [];
	const server = createHttpServer({} as ApplicationPort, {
		auth: devHeaderAuthenticator,
		routes: testRoutes(),
		log: (line) => logs.push(line),
	});
	servers.push(server);
	await new Promise<void>((resolve) =>
		server.listen(0, "127.0.0.1", resolve),
	);
	const address = server.address();
	if (address === null || typeof address === "string")
		throw new Error("server did not bind");
	return { base: `http://127.0.0.1:${address.port}`, logs };
}

async function request(
	base: string,
	method: string,
	path: string,
	body?: string,
): Promise<{
	status: number;
	contentType: string | null;
	requestId: string | null;
	problem: ProblemDetails | null;
	result: unknown;
}> {
	const response = await fetch(`${base}${path}`, {
		method,
		headers:
			body === undefined ? {} : { "content-type": "application/json" },
		body,
	});
	const parsed = await readApiResponse<unknown>(response);
	return {
		status: parsed.status,
		contentType: response.headers.get("content-type"),
		requestId: response.headers.get("x-request-id"),
		problem: parsed.problem,
		result: parsed.result,
	};
}

describe("HTTP error contract", () => {
	it("keeps success results as JSON", async () => {
		const { base } = await startServer();
		const response = await request(base, "GET", "/ok");
		expect(response.status).toBe(200);
		expect(response.contentType).toContain("application/json");
		expect(response.result).toMatchObject({
			ok: true,
			data: { hello: "world" },
		});
		expect(response.problem).toBeNull();
	});

	it("returns known app errors as Problem Details with status, instance, and request id", async () => {
		const { base } = await startServer();
		const response = await request(base, "GET", "/missing");
		expect(response.status).toBe(404);
		expect(response.contentType).toBe(
			"application/problem+json; charset=utf-8",
		);
		expect(response.problem).toMatchObject({
			type: "https://housing-ops.dev/problems/offer-not-found",
			title: "Not Found",
			status: 404,
			detail: "offer not found: x",
			instance: "/missing",
			code: "OFFER_NOT_FOUND",
			hint: "check the offer id",
		});
		expect(response.problem?.requestId).toBe(response.requestId);
		expect(response.requestId).toMatch(/^[0-9a-f-]{36}$/);
	});

	it("returns structured validation errors as JSON pointers", async () => {
		const { base } = await startServer();
		const response = await request(base, "POST", "/invalid", "{}");
		expect(response.status).toBe(400);
		expect(response.contentType).toBe(
			"application/problem+json; charset=utf-8",
		);
		expect(response.problem).toMatchObject({
			code: "VALIDATION",
			status: 400,
			title: "Bad Request",
			detail: "validation failed",
			instance: "/invalid",
		});
		expect(response.problem?.errors).toEqual([
			{ pointer: "/path", detail: expect.any(String) },
		]);
	});

	it("rejects malformed JSON as a validation problem", async () => {
		const { base } = await startServer();
		const response = await request(base, "POST", "/invalid", "{nope");
		expect(response.status).toBe(400);
		expect(response.problem).toMatchObject({
			code: "VALIDATION",
			status: 400,
		});
		expect(response.problem?.errors?.[0]?.pointer).toBe("");
	});

	it("keeps unknown errors opaque and logs the full cause server-side", async () => {
		const { base, logs } = await startServer();
		const response = await request(base, "GET", "/boom");
		expect(response.status).toBe(500);
		expect(response.problem).toMatchObject({
			type: "https://housing-ops.dev/problems/internal-error",
			title: "Internal Server Error",
			status: 500,
			detail: "internal error",
			instance: "/boom",
			code: "INTERNAL_ERROR",
		});
		expect(JSON.stringify(response.problem)).not.toContain(
			"secret database detail",
		);
		const logged = logs.join("\n");
		expect(logged).toContain("secret database detail");
		expect(logged).toContain(response.requestId ?? "");
		expect(logged).toContain("/boom");
	});

	it("returns 503 with Retry-After for retryable storage failures", async () => {
		const { base, logs } = await startServer();
		const response = await request(base, "GET", "/busy");
		expect(response.status).toBe(503);
		expect(response.problem).toMatchObject({
			type: "https://housing-ops.dev/problems/storage-unavailable",
			title: "Service Unavailable",
			status: 503,
			detail: "storage is temporarily unavailable",
			code: "STORAGE_UNAVAILABLE",
		});
		expect(logs.join("\n")).toContain("SQLITE_BUSY");
		const raw = await fetch(`${base}/busy`, { method: "GET" });
		expect(raw.headers.get("retry-after")).toBe("1");
	});
});
