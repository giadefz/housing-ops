import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { afterEach, describe, expect, it } from "vitest";
import { createHttpServer } from "../src/adapters/primary/http/server.js";
import { createKeycloakAuth } from "../src/adapters/primary/http/keycloak/auth.js";
import { createOidcClient } from "../src/adapters/primary/http/keycloak/oidc.js";
import type { Result } from "../src/adapters/primary/shared/result.js";
import { createApplication } from "../src/bundled.js";
import type { ApplicationPort } from "../src/core/ports/application.port.js";
import type { InitInput } from "../src/core/schemas/init.js";

const CLIENT_ID = "housing-ops-client";

interface KeyPair {
	publicKey: CryptoKey;
	privateKey: CryptoKey;
}

interface CodeEntry {
	nonce: string;
	codeChallenge: string;
	redirectUri: string;
	claims: { sub: string; email: string; name?: string };
}

interface FakeIdp {
	url: string;
	key: KeyPair;
	codes: Map<string, CodeEntry>;
	registerCode(code: string, entry: CodeEntry): void;
	sign(
		claims: Record<string, unknown>,
		options?: {
			audience?: string;
			issuer?: string;
			expiration?: string | number;
			key?: KeyPair;
		},
	): Promise<string>;
	close(): Promise<void>;
}

async function startFakeIdp(): Promise<FakeIdp> {
	const key = await generateKeyPair("RS256");
	const publicJwk = {
		...key.publicKey,
		...(await exportJWK(key.publicKey)),
		kid: "test-key",
		alg: "RS256",
		use: "sig",
	};
	const { alg: _alg, use: _use, ...jwk } = publicJwk;
	const codes = new Map<string, CodeEntry>();
	let base = "";
	const server = http.createServer((request, response) => {
		const url = new URL(request.url ?? "/", "http://localhost");
		if (url.pathname === "/.well-known/openid-configuration") {
			sendJson(response, 200, {
				issuer: base,
				authorization_endpoint: `${base}/authorize`,
				token_endpoint: `${base}/token`,
				jwks_uri: `${base}/jwks`,
			});
			return;
		}
		if (url.pathname === "/jwks") {
			sendJson(response, 200, {
				keys: [{ ...jwk, kid: "test-key", alg: "RS256", use: "sig" }],
			});
			return;
		}
		if (url.pathname === "/token") {
			void handleToken(request, response);
			return;
		}
		sendJson(response, 404, { error: "not_found" });
	});
	await new Promise<void>((resolve) =>
		server.listen(0, "127.0.0.1", resolve),
	);
	const address = server.address();
	if (address === null || typeof address === "string")
		throw new Error("fake idp did not bind");
	base = `http://127.0.0.1:${address.port}`;

	async function handleToken(
		request: http.IncomingMessage,
		response: http.ServerResponse,
	): Promise<void> {
		const chunks: Buffer[] = [];
		for await (const chunk of request) chunks.push(Buffer.from(chunk));
		const body = new URLSearchParams(
			Buffer.concat(chunks).toString("utf8"),
		);
		const code = body.get("code") ?? "";
		const entry = codes.get(code);
		if (entry === undefined)
			return sendJson(response, 400, { error: "invalid_grant" });
		const verifier = body.get("code_verifier") ?? "";
		const challenge = crypto
			.createHash("sha256")
			.update(verifier)
			.digest("base64url");
		if (challenge !== entry.codeChallenge)
			return sendJson(response, 400, { error: "invalid_grant" });
		if (body.get("redirect_uri") !== entry.redirectUri)
			return sendJson(response, 400, { error: "invalid_grant" });
		const idToken = await idp.sign(
			{ ...entry.claims, nonce: entry.nonce },
			{ audience: CLIENT_ID },
		);
		sendJson(response, 200, { id_token: idToken, token_type: "Bearer" });
	}

	const idp: FakeIdp = {
		url: base,
		key,
		codes,
		registerCode(code, entry) {
			codes.set(code, entry);
		},
		async sign(claims, options = {}) {
			const audience = options.audience ?? CLIENT_ID;
			const issuer = options.issuer ?? base;
			const expiration = options.expiration ?? "5m";
			const signingKey = options.key ?? key;
			return new SignJWT(claims)
				.setProtectedHeader({ alg: "RS256", kid: "test-key" })
				.setIssuer(issuer)
				.setAudience(audience)
				.setIssuedAt()
				.setExpirationTime(expiration)
				.sign(signingKey.privateKey);
		},
		async close() {
			await new Promise<void>((resolve) => server.close(() => resolve()));
		},
	};
	return idp;
}

function sendJson(
	response: http.ServerResponse,
	status: number,
	payload: unknown,
): void {
	response.writeHead(status, { "content-type": "application/json" });
	response.end(JSON.stringify(payload));
}

let cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
	for (const cleanup of [...cleanups].reverse()) await cleanup();
	cleanups = [];
});

interface TestServer {
	base: string;
	app: ApplicationPort;
	idp: FakeIdp;
}

async function startTestServer(options?: {
	invites?: Array<{ email: string; role: "member" | "admin" }>;
}): Promise<TestServer> {
	const idp = await startFakeIdp();
	cleanups.push(() => idp.close());
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "housing-ops-kc-"));
	cleanups.push(() => fs.rmSync(root, { recursive: true, force: true }));
	const bootstrap: InitInput = {
		instance: {
			version: 1,
			name: "Home",
			country: "ie",
			market: "rent",
			interfaces: ["http"],
			auth: { issuer: idp.url, clientId: CLIENT_ID },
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
	const initial = await createApplication(root, "http");
	await initial.init({ input: bootstrap, force: false });
	const app = await createApplication(root, "http");
	for (const invite of options?.invites ?? []) await app.inviteMember(invite);
	const keycloakOptions = {
		issuer: idp.url,
		clientId: CLIENT_ID,
		audience: CLIENT_ID,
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

async function requestJson<T>(
	url: string,
	options: {
		method?: string;
		headers?: Record<string, string>;
		body?: unknown;
	} = {},
): Promise<{ status: number; result: Result<T> }> {
	const headers: Record<string, string> = { ...options.headers };
	let body: string | undefined;
	if (options.body !== undefined) {
		headers["content-type"] = "application/json";
		body = JSON.stringify(options.body);
	}
	const response = await fetch(url, {
		method: options.method ?? "GET",
		headers,
		body,
		redirect: "manual",
	});
	return {
		status: response.status,
		result: (await response.json()) as Result<T>,
	};
}

describe("keycloak auth", () => {
	it("accepts a bearer token, binds the invite, and unlocks the admin API", async () => {
		const { base, app, idp } = await startTestServer({
			invites: [{ email: "carol@example.com", role: "admin" }],
		});
		const token = await idp.sign({
			sub: "kc-carol",
			email: "carol@example.com",
			name: "Carol",
		});
		const headers = { authorization: `Bearer ${token}` };
		const config = await requestJson<{ pipeline: unknown }>(
			`${base}/admin/config`,
			{ headers },
		);
		expect(config.status).toBe(200);
		expect(config.result.ok).toBe(true);
		const invite = await requestJson<{ email: string; role: string }>(
			`${base}/admin/invites`,
			{
				method: "POST",
				headers,
				body: { email: "Dave@Example.com", role: "member" },
			},
		);
		expect(invite.result).toMatchObject({
			ok: true,
			data: { email: "dave@example.com", role: "member" },
		});
		const directory = await requestJson<{
			members: Array<{ name: string; role: string }>;
			invites: Array<{ email: string }>;
		}>(`${base}/admin/members`, { headers });
		expect(directory.result.ok).toBe(true);
		if (directory.result.ok) {
			expect(
				directory.result.data.members.some(
					(member) =>
						member.name === "Carol" && member.role === "admin",
				),
			).toBe(true);
			expect(
				directory.result.data.invites.map((entry) => entry.email),
			).toEqual(["dave@example.com"]);
		}
		const directory2 = await app.listMembers();
		expect(
			directory2.members.filter((member) => member.name === "Carol"),
		).toHaveLength(1);
	});

	it("rejects unknown, invalid, expired, and wrong-audience bearer tokens", async () => {
		const { base, idp } = await startTestServer();
		const unknown = await idp.sign({
			sub: "kc-nobody",
			email: "nobody@example.com",
		});
		expect(
			(
				await requestJson(`${base}/me/feed`, {
					headers: { authorization: `Bearer ${unknown}` },
				})
			).status,
		).toBe(401);
		const otherKey = await generateKeyPair("RS256");
		const forged = await idp.sign(
			{ sub: "kc-x", email: "x@example.com" },
			{ key: otherKey },
		);
		expect(
			(
				await requestJson(`${base}/me/feed`, {
					headers: { authorization: `Bearer ${forged}` },
				})
			).status,
		).toBe(401);
		const expired = await idp.sign(
			{ sub: "kc-x", email: "x@example.com" },
			{ expiration: Math.floor(Date.now() / 1000) - 60 },
		);
		expect(
			(
				await requestJson(`${base}/me/feed`, {
					headers: { authorization: `Bearer ${expired}` },
				})
			).status,
		).toBe(401);
		const wrongAudience = await idp.sign(
			{ sub: "kc-x", email: "x@example.com" },
			{ audience: "other-service" },
		);
		expect(
			(
				await requestJson(`${base}/me/feed`, {
					headers: { authorization: `Bearer ${wrongAudience}` },
				})
			).status,
		).toBe(401);
	});

	it("runs the BFF login, session cookie, admin check, and logout", async () => {
		const { base, app, idp } = await startTestServer({
			invites: [{ email: "bob@example.com", role: "member" }],
		});
		const login = await fetch(`${base}/auth/login?returnTo=/me/feed`, {
			redirect: "manual",
		});
		expect(login.status).toBe(302);
		const location = login.headers.get("location") ?? "";
		const authorize = new URL(location);
		expect(authorize.origin).toBe(idp.url);
		expect(authorize.pathname).toBe("/authorize");
		expect(authorize.searchParams.get("client_id")).toBe(CLIENT_ID);
		expect(authorize.searchParams.get("response_type")).toBe("code");
		expect(authorize.searchParams.get("code_challenge_method")).toBe(
			"S256",
		);
		expect(authorize.searchParams.get("scope")).toContain("openid");
		const state = authorize.searchParams.get("state") ?? "";
		const nonce = authorize.searchParams.get("nonce") ?? "";
		const codeChallenge =
			authorize.searchParams.get("code_challenge") ?? "";
		const redirectUri = authorize.searchParams.get("redirect_uri") ?? "";
		expect(redirectUri).toBe(`${base}/auth/callback`);
		idp.registerCode("code-1", {
			nonce,
			codeChallenge,
			redirectUri,
			claims: {
				sub: "kc-bob",
				email: "bob@example.com",
				name: "Bob",
			},
		});
		const callback = await fetch(
			`${base}/auth/callback?code=code-1&state=${encodeURIComponent(state)}`,
			{ redirect: "manual" },
		);
		expect(callback.status).toBe(302);
		expect(callback.headers.get("location")).toBe("/me/feed");
		const setCookie = callback.headers.get("set-cookie") ?? "";
		expect(setCookie).toContain("housing_ops_session=");
		expect(setCookie).toContain("HttpOnly");
		expect(setCookie).toContain("SameSite=Lax");
		const cookie = setCookie.split(";")[0] ?? "";
		const feed = await requestJson<{ total: number }>(`${base}/me/feed`, {
			headers: { cookie },
		});
		expect(feed.status).toBe(200);
		expect(feed.result).toMatchObject({
			ok: true,
			data: { total: 0, unjudged: 0, judged: 0 },
		});
		const forbidden = await requestJson(`${base}/admin/config`, {
			headers: { cookie },
		});
		expect(forbidden.status).toBe(403);
		expect(forbidden.result).toMatchObject({
			ok: false,
			error: { code: "FORBIDDEN" },
		});
		const directory = await app.listMembers();
		expect(directory.invites).toEqual([]);
		expect(
			directory.members.some(
				(member) => member.name === "Bob" && member.role === "member",
			),
		).toBe(true);
		const logout = await fetch(`${base}/auth/logout`, {
			method: "POST",
			headers: { cookie },
			redirect: "manual",
		});
		expect(logout.status).toBe(302);
		expect(logout.headers.get("set-cookie")).toContain("Max-Age=0");
		const afterLogout = await requestJson(`${base}/me/feed`, {
			headers: { cookie },
		});
		expect(afterLogout.status).toBe(401);
	});

	it("refuses login when the identity has no invite", async () => {
		const { base, idp } = await startTestServer();
		const login = await fetch(`${base}/auth/login`, { redirect: "manual" });
		const authorize = new URL(login.headers.get("location") ?? "");
		const state = authorize.searchParams.get("state") ?? "";
		idp.registerCode("code-none", {
			nonce: authorize.searchParams.get("nonce") ?? "",
			codeChallenge: authorize.searchParams.get("code_challenge") ?? "",
			redirectUri: authorize.searchParams.get("redirect_uri") ?? "",
			claims: {
				sub: "kc-nobody",
				email: "nobody@example.com",
			},
		});
		const callback = await fetch(
			`${base}/auth/callback?code=code-none&state=${encodeURIComponent(state)}`,
			{ redirect: "manual" },
		);
		expect(callback.status).toBe(403);
		expect(callback.headers.get("set-cookie")).toBeNull();
	});

	it("rejects an invalid or missing callback state", async () => {
		const { base } = await startTestServer();
		const badState = await fetch(
			`${base}/auth/callback?code=code&state=missing`,
			{ redirect: "manual" },
		);
		expect(badState.status).toBe(401);
		const missing = await fetch(`${base}/auth/callback`, {
			redirect: "manual",
		});
		expect(missing.status).toBe(401);
	});

	it("fetches discovery and backchannel endpoints from the internal origin", async () => {
		const key = await generateKeyPair("RS256");
		const jwk = {
			...(await exportJWK(key.publicKey)),
			kid: "internal-key",
			alg: "RS256",
			use: "sig",
		};
		const publicIssuer = "http://public.example/realms/housing-ops";
		let base = "";
		const server = http.createServer((request, response) => {
			const url = new URL(request.url ?? "/", "http://localhost");
			if (url.pathname === "/.well-known/openid-configuration") {
				sendJson(response, 200, {
					issuer: publicIssuer,
					authorization_endpoint: `${publicIssuer}/protocol/openid-connect/auth`,
					token_endpoint: `${publicIssuer}/protocol/openid-connect/token`,
					jwks_uri: `${publicIssuer}/protocol/openid-connect/certs`,
				});
				return;
			}
			if (
				url.pathname ===
				"/realms/housing-ops/protocol/openid-connect/certs"
			) {
				sendJson(response, 200, { keys: [jwk] });
				return;
			}
			if (
				url.pathname ===
				"/realms/housing-ops/protocol/openid-connect/token"
			) {
				void tokenResponse(request, response);
				return;
			}
			sendJson(response, 404, {});
		});
		async function tokenResponse(
			request: http.IncomingMessage,
			response: http.ServerResponse,
		): Promise<void> {
			for await (const _chunk of request) {
				// drain the request body before answering
			}
			const idToken = await new SignJWT({
				sub: "kc-internal",
				email: "internal@example.com",
			})
				.setProtectedHeader({ alg: "RS256", kid: "internal-key" })
				.setIssuer(publicIssuer)
				.setAudience("housing-ops")
				.setIssuedAt()
				.setExpirationTime("5m")
				.sign(key.privateKey);
			sendJson(response, 200, { id_token: idToken });
		}
		await new Promise<void>((resolve) =>
			server.listen(0, "127.0.0.1", resolve),
		);
		cleanups.push(
			() => new Promise<void>((resolve) => server.close(() => resolve())),
		);
		const address = server.address();
		if (address === null || typeof address === "string")
			throw new Error("internal idp did not bind");
		base = `http://127.0.0.1:${address.port}`;
		const client = createOidcClient({
			issuer: publicIssuer,
			clientId: "housing-ops",
			internalUrl: base,
		});
		const discovery = await client.discovery();
		expect(discovery.authorization_endpoint).toBe(
			`${publicIssuer}/protocol/openid-connect/auth`,
		);
		expect(discovery.token_endpoint).toBe(
			`${base}/realms/housing-ops/protocol/openid-connect/token`,
		);
		expect(discovery.jwks_uri).toBe(
			`${base}/realms/housing-ops/protocol/openid-connect/certs`,
		);
		const idToken = await client.exchangeCode({
			code: "code",
			redirectUri: "http://localhost:3000/auth/callback",
			codeVerifier: "verifier",
		});
		const claims = await client.verify(idToken, {
			audience: "housing-ops",
		});
		expect(claims.subject).toBe("kc-internal");
	});
});
