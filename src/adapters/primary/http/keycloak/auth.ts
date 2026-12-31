import type { IncomingMessage, ServerResponse } from "node:http";
import type { ApplicationPort } from "../../../../core/ports/application.port.js";
import { errorMessage } from "../../../../core/errors/message.js";
import { fail } from "../../shared/result.js";
import type { Actor, Authenticator, AuthFlow } from "../auth.js";
import { logError } from "../../shared/error-log.js";
import { sendResult, type ResponseMeta } from "../respond.js";
import { clearSessionCookie, readCookie, sessionCookie } from "./cookies.js";
import { createOidcClient, type OidcClaims } from "./oidc.js";
import { MemoryAuthStore, pkceChallenge, randomToken } from "./session.js";

const SESSION_COOKIE = "housing_ops_session";
const DEFAULT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LOGIN_TTL_SECONDS = DEFAULT_SESSION_TTL_MS / 1000;

/** Everything the Keycloak adapter needs to validate tokens, run the BFF flow, and bind invites. */
export interface KeycloakAuthOptions {
	issuer: string;
	clientId: string;
	audience?: string;
	clientSecret?: string;
	internalUrl?: string;
	publicUrl: string;
	app: ApplicationPort;
	sessionTtlMs?: number;
	cookieSecure?: boolean;
	log?: (message: string) => void;
}

/** The Keycloak implementation of both the API auth seam and the browser BFF flow. */
export interface KeycloakAuth extends Authenticator, AuthFlow {}

/** Builds the Keycloak authenticator and BFF flow for one instance. */
export function createKeycloakAuth(options: KeycloakAuthOptions): KeycloakAuth {
	const oidc = createOidcClient({
		issuer: options.issuer,
		clientId: options.clientId,
		clientSecret: options.clientSecret,
		internalUrl: options.internalUrl,
	});
	const sessions = new MemoryAuthStore(
		options.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS,
	);
	const secureCookies =
		options.cookieSecure ?? options.publicUrl.startsWith("https://");
	const log = options.log ?? (() => {});
	const sessionMaxAge = Math.floor(
		(options.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS) / 1000,
	);
	return {
		async authenticate(request): Promise<Actor | null> {
			const bearer = bearerToken(request.headers.authorization);
			if (bearer !== null) return authenticateToken(bearer);
			const sessionId = readCookie(
				request.headers.cookie,
				SESSION_COOKIE,
			);
			if (sessionId === null) return null;
			return authenticateSession(sessionId);
		},
		async handle(request, response, url, meta): Promise<boolean> {
			if (url.pathname === "/auth/login")
				return startLogin(request, response, url, meta);
			if (url.pathname === "/auth/callback")
				return finishLogin(request, response, url, meta);
			if (url.pathname === "/auth/logout")
				return logout(request, response, meta);
			return false;
		},
	};

	async function authenticateToken(token: string): Promise<Actor | null> {
		try {
			const claims = await oidc.verify(token, {
				audience: options.audience ?? options.clientId,
			});
			return actorFromClaims(claims);
		} catch (error) {
			log(`keycloak token rejected: ${errorMessage(error)}`);
			return null;
		}
	}

	async function actorFromClaims(claims: OidcClaims): Promise<Actor | null> {
		const member = await options.app.resolveIdentity({
			subject: claims.subject,
			email: claims.email,
			name: claims.name,
		});
		return member === null
			? null
			: { memberId: member.id, role: member.role };
	}

	async function authenticateSession(
		sessionId: string,
	): Promise<Actor | null> {
		const session = sessions.findSession(sessionId);
		if (session === null) return null;
		const member = await options.app.resolveIdentity({
			subject: session.subject,
		});
		return member === null
			? null
			: { memberId: member.id, role: member.role };
	}

	async function startLogin(
		request: IncomingMessage,
		response: ServerResponse,
		url: URL,
		meta: ResponseMeta,
	): Promise<boolean> {
		if (request.method !== "GET") {
			sendResult(response, methodNotAllowed("GET"), meta);
			return true;
		}
		try {
			const discovered = await oidc.discovery();
			const state = randomToken(24);
			const nonce = randomToken(24);
			const verifier = randomToken(32);
			const redirectUri = `${options.publicUrl.replace(/\/+$/, "")}/auth/callback`;
			sessions.savePending(state, {
				nonce,
				verifier,
				redirectUri,
				returnTo: safeReturnTo(url.searchParams.get("returnTo")),
			});
			const authorize = new URL(discovered.authorization_endpoint);
			authorize.searchParams.set("client_id", options.clientId);
			authorize.searchParams.set("redirect_uri", redirectUri);
			authorize.searchParams.set("response_type", "code");
			authorize.searchParams.set("scope", "openid email profile");
			authorize.searchParams.set("state", state);
			authorize.searchParams.set("nonce", nonce);
			authorize.searchParams.set(
				"code_challenge",
				pkceChallenge(verifier),
			);
			authorize.searchParams.set("code_challenge_method", "S256");
			redirect(response, authorize.toString());
		} catch (error) {
			logError(
				log,
				"keycloak",
				{ requestId: meta.requestId, path: meta.path },
				error,
			);
			sendResult(response, loginFailed(), meta);
		}
		return true;
	}

	async function finishLogin(
		request: IncomingMessage,
		response: ServerResponse,
		url: URL,
		meta: ResponseMeta,
	): Promise<boolean> {
		if (request.method !== "GET") {
			sendResult(response, methodNotAllowed("GET"), meta);
			return true;
		}
		const state = url.searchParams.get("state");
		const code = url.searchParams.get("code");
		const pending = state === null ? null : sessions.takePending(state);
		if (pending === null || code === null) {
			sendResult(
				response,
				fail({
					code: "UNAUTHENTICATED",
					message: "invalid or expired login state",
				}),
				meta,
			);
			return true;
		}
		try {
			const idToken = await oidc.exchangeCode({
				code,
				redirectUri: pending.redirectUri,
				codeVerifier: pending.verifier,
			});
			const claims = await oidc.verify(idToken, {
				audience: options.clientId,
				nonce: pending.nonce,
			});
			const actor = await actorFromClaims(claims);
			if (actor === null) {
				sendResult(
					response,
					fail({
						code: "FORBIDDEN",
						message: "this identity has no invitation",
					}),
					meta,
				);
				return true;
			}
			const sessionId = sessions.createSession(claims.subject, idToken);
			redirect(
				response,
				pending.returnTo,
				sessionCookie(SESSION_COOKIE, sessionId, {
					maxAgeSeconds: sessionMaxAge,
					secure: secureCookies,
				}),
			);
		} catch (error) {
			logError(
				log,
				"keycloak",
				{ requestId: meta.requestId, path: meta.path },
				error,
			);
			sendResult(response, loginFailed(), meta);
		}
		return true;
	}

	async function logout(
		request: IncomingMessage,
		response: ServerResponse,
		meta: ResponseMeta,
	): Promise<boolean> {
		if (request.method !== "POST") {
			sendResult(response, methodNotAllowed("POST"), meta);
			return true;
		}
		const sessionId = readCookie(request.headers.cookie, SESSION_COOKIE);
		const session =
			sessionId === null ? null : sessions.findSession(sessionId);
		if (sessionId !== null) sessions.deleteSession(sessionId);
		let target = "/";
		try {
			const discovered = await oidc.discovery();
			if (discovered.end_session_endpoint !== undefined) {
				const endSession = new URL(discovered.end_session_endpoint);
				endSession.searchParams.set("client_id", options.clientId);
				if (session?.idToken !== undefined)
					endSession.searchParams.set(
						"id_token_hint",
						session.idToken,
					);
				endSession.searchParams.set(
					"post_logout_redirect_uri",
					`${options.publicUrl.replace(/\/+$/, "")}/`,
				);
				target = endSession.toString();
			}
		} catch (error) {
			// Local logout still succeeds even if the provider is unreachable.
			logError(
				log,
				"keycloak",
				{ requestId: meta.requestId, path: meta.path },
				error,
			);
		}
		redirect(
			response,
			target,
			clearSessionCookie(SESSION_COOKIE, secureCookies),
		);
		return true;
	}
}

function bearerToken(header: string | undefined): string | null {
	if (header === undefined) return null;
	const match = /^Bearer\s+(.+)$/i.exec(header.trim());
	return match?.[1] ?? null;
}

function safeReturnTo(value: string | null): string {
	if (value === null || !value.startsWith("/") || value.startsWith("//"))
		return "/";
	return value;
}

function redirect(
	response: ServerResponse,
	location: string,
	cookie?: string,
): void {
	const headers: Record<string, string> = {
		location,
		"cache-control": "no-store",
	};
	if (cookie !== undefined) headers["set-cookie"] = cookie;
	response.writeHead(302, headers);
	response.end();
}

function methodNotAllowed(expected: string) {
	return fail({
		code: "METHOD_NOT_ALLOWED",
		message: `this auth route requires ${expected}`,
		hint: `use ${expected}`,
	});
}

function loginFailed() {
	return fail({
		code: "UNAUTHENTICATED",
		message: "login failed",
	});
}
