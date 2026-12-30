import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { devHeaderAuthenticator } from "../src/adapters/primary/http/auth.js";
import { createHttpServer } from "../src/adapters/primary/http/server.js";
import { readApiResponse } from "./api-response.js";
import type { ApplicationPort } from "../src/core/ports/application.port.js";

let cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
	for (const cleanup of [...cleanups].reverse()) await cleanup();
	cleanups = [];
});

async function startStaticServer(): Promise<string> {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "housing-ops-web-"));
	cleanups.push(() => fs.rmSync(root, { recursive: true, force: true }));
	fs.mkdirSync(path.join(root, "assets"), { recursive: true });
	fs.writeFileSync(
		path.join(root, "index.html"),
		'<!doctype html><div id="root"></div>',
	);
	fs.writeFileSync(path.join(root, "assets", "app.js"), "console.log('hi')");
	fs.writeFileSync(path.join(root, "assets", "app.css"), "body{}");
	fs.writeFileSync(path.join(path.dirname(root), "outside.txt"), "secret");
	const server = createHttpServer({} as ApplicationPort, {
		auth: devHeaderAuthenticator,
		staticDir: root,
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
		throw new Error("server did not bind");
	return `http://127.0.0.1:${address.port}`;
}

describe("static frontend serving", () => {
	it("serves index and built assets with content types and cache headers", async () => {
		const base = await startStaticServer();
		const index = await fetch(`${base}/`);
		expect(index.status).toBe(200);
		expect(index.headers.get("content-type")).toContain("text/html");
		expect(await index.text()).toContain("root");

		const script = await fetch(`${base}/assets/app.js`);
		expect(script.status).toBe(200);
		expect(script.headers.get("content-type")).toContain("text/javascript");
		expect(script.headers.get("cache-control")).toContain("immutable");
		expect(await script.text()).toBe("console.log('hi')");
	});

	it("falls back to index for client paths without an extension", async () => {
		const base = await startStaticServer();
		const page = await fetch(`${base}/profile`);
		expect(page.status).toBe(200);
		expect(page.headers.get("content-type")).toContain("text/html");
	});

	it("keeps API paths as JSON problem responses", async () => {
		const base = await startStaticServer();
		const response = await fetch(`${base}/me/missing`);
		expect(response.status).toBe(404);
		expect(response.headers.get("content-type")).toContain(
			"application/problem+json",
		);
		const parsed = await readApiResponse(response);
		expect(parsed.problem).toMatchObject({ code: "ROUTE_NOT_FOUND" });
	});

	it("does not serve files outside the static directory", async () => {
		const base = await startStaticServer();
		const response = await fetch(`${base}/assets/../../outside.txt`);
		expect(response.headers.get("content-type")).not.toContain(
			"text/plain",
		);
		expect(await response.text()).not.toContain("secret");
	});
});
