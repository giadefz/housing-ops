import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

/** What discovery tells us about the identity provider. */
export interface OidcDiscovery {
	issuer: string;
	authorization_endpoint: string;
	token_endpoint: string;
	jwks_uri: string;
}

/** The identity facts taken from verified token claims. */
export interface OidcClaims {
	subject: string;
	email?: string;
	name?: string;
}

/** Thrown when discovery, token exchange, or token verification fails. */
export class OidcError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "OidcError";
	}
}

export interface OidcClientConfig {
	issuer: string;
	clientId: string;
	clientSecret?: string;
}

export interface OidcClient {
	discovery(): Promise<OidcDiscovery>;
	verify(
		token: string,
		options: { audience: string; nonce?: string },
	): Promise<OidcClaims>;
	exchangeCode(input: {
		code: string;
		redirectUri: string;
		codeVerifier: string;
	}): Promise<string>;
}

/** Talks to one OIDC issuer: discovery, token exchange, and JWKS verification. */
export function createOidcClient(config: OidcClientConfig): OidcClient {
	let discoveryPromise: Promise<OidcDiscovery> | null = null;
	let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
	return {
		discovery: () => {
			discoveryPromise ??= fetchDiscovery(config.issuer);
			return discoveryPromise;
		},
		async verify(token, options) {
			const found = await ensureDiscovery();
			jwks ??= createRemoteJWKSet(new URL(found.jwks_uri));
			const verified = await jwtVerify(token, jwks, {
				issuer: config.issuer,
				audience: options.audience,
			});
			if (
				options.nonce !== undefined &&
				verified.payload.nonce !== options.nonce
			)
				throw new OidcError("token nonce mismatch");
			return claimsFrom(verified.payload);
		},
		async exchangeCode(input) {
			const found = await ensureDiscovery();
			const body = new URLSearchParams({
				grant_type: "authorization_code",
				code: input.code,
				redirect_uri: input.redirectUri,
				client_id: config.clientId,
				code_verifier: input.codeVerifier,
			});
			if (config.clientSecret !== undefined)
				body.set("client_secret", config.clientSecret);
			const response = await fetch(found.token_endpoint, {
				method: "POST",
				headers: {
					"content-type": "application/x-www-form-urlencoded",
				},
				body,
			});
			if (!response.ok)
				throw new OidcError(
					`token endpoint failed: ${response.status}`,
				);
			const payload = (await response.json()) as { id_token?: unknown };
			if (typeof payload.id_token !== "string")
				throw new OidcError("token response has no id_token");
			return payload.id_token;
		},
	};

	async function ensureDiscovery(): Promise<OidcDiscovery> {
		if (discoveryPromise === null)
			discoveryPromise = fetchDiscovery(config.issuer);
		return discoveryPromise;
	}
}

async function fetchDiscovery(issuer: string): Promise<OidcDiscovery> {
	const base = issuer.replace(/\/+$/, "");
	const response = await fetch(`${base}/.well-known/openid-configuration`);
	if (!response.ok)
		throw new OidcError(`discovery failed: ${response.status}`);
	const document = (await response.json()) as Record<string, unknown>;
	return {
		issuer: requireString(document, "issuer"),
		authorization_endpoint: requireString(
			document,
			"authorization_endpoint",
		),
		token_endpoint: requireString(document, "token_endpoint"),
		jwks_uri: requireString(document, "jwks_uri"),
	};
}

function requireString(document: Record<string, unknown>, key: string): string {
	const value = document[key];
	if (typeof value !== "string" || value.length === 0)
		throw new OidcError(`discovery document missing ${key}`);
	return value;
}

function claimsFrom(payload: JWTPayload): OidcClaims {
	const subject = typeof payload.sub === "string" ? payload.sub : "";
	if (subject.length === 0) throw new OidcError("token has no subject");
	const email =
		typeof payload.email === "string" && payload.email_verified !== false
			? payload.email
			: undefined;
	const name =
		typeof payload.name === "string"
			? payload.name
			: typeof payload.preferred_username === "string"
				? payload.preferred_username
				: undefined;
	return { subject, email, name };
}
