import crypto from "node:crypto";
import http from "node:http";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";

export const TEST_CLIENT_ID = "housing-ops-client";

export interface KeyPair {
	publicKey: CryptoKey;
	privateKey: CryptoKey;
}

export interface CodeEntry {
	nonce: string;
	codeChallenge: string;
	redirectUri: string;
	claims: { sub: string; email: string; name?: string };
}

export interface FakeIdp {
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

export async function startFakeIdp(): Promise<FakeIdp> {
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
				end_session_endpoint: `${base}/logout`,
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
			{ audience: TEST_CLIENT_ID },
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
			const audience = options.audience ?? TEST_CLIENT_ID;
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

export function sendJson(
	response: http.ServerResponse,
	status: number,
	payload: unknown,
): void {
	response.writeHead(status, { "content-type": "application/json" });
	response.end(JSON.stringify(payload));
}
