import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

/** What discovery tells us about the identity provider. */
export interface OidcDiscovery {
	issuer: string;
	authorization_endpoint: string;
	token_endpoint: string;
	jwks_uri: string;
	/** Optional: providers that support RP-initiated logout advertise it here. */
	end_session_endpoint?: string;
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
	/** Internal base origin for backchannel calls (discovery, token, JWKS) when the public issuer is not reachable from the server. */
	internalUrl?: string;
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
			discoveryPromise ??= fetchDiscovery(
				config.issuer,
				config.internalUrl,
			);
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
			discoveryPromise = fetchDiscovery(
				config.issuer,
				config.internalUrl,
			);
		return discoveryPromise;
	}
}

async function fetchDiscovery(
	issuer: string,
	internalUrl?: string,
): Promise<OidcDiscovery> {
	const base = internalIssuer(issuer, internalUrl);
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
		token_endpoint: rewriteOrigin(
			requireString(document, "token_endpoint"),
			internalUrl,
		),
		jwks_uri: rewriteOrigin(
			requireString(document, "jwks_uri"),
			internalUrl,
		),
		...withEndSession(document),
	};
}

function withEndSession(document: Record<string, unknown>): {
	end_session_endpoint?: string;
} {
	const endpoint = optionalString(document, "end_session_endpoint");
	return endpoint === undefined ? {} : { end_session_endpoint: endpoint };
}

function optionalString(
	document: Record<string, unknown>,
	key: string,
): string | undefined {
	const value = document[key];
	return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** Rewrites the issuer's origin to the internal base while keeping its realm path. */
function internalIssuer(issuer: string, internalUrl?: string): string {
	const clean = issuer.replace(/\/+$/, "");
	if (internalUrl === undefined) return clean;
	const internal = new URL(internalUrl);
	const rewritten = new URL(clean);
	rewritten.protocol = internal.protocol;
	rewritten.hostname = internal.hostname;
	rewritten.port = internal.port;
	return rewritten.toString().replace(/\/+$/, "");
}

/** Replaces an endpoint's origin with the internal base origin, keeping its path. */
function rewriteOrigin(endpoint: string, internalUrl?: string): string {
	if (internalUrl === undefined) return endpoint;
	const internal = new URL(internalUrl);
	const discovered = new URL(endpoint);
	discovered.protocol = internal.protocol;
	discovered.hostname = internal.hostname;
	discovered.port = internal.port;
	return discovered.toString();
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
