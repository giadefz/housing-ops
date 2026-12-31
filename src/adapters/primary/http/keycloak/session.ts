import crypto from "node:crypto";

/** A logged-in browser session, keyed by its cookie value. */
export interface Session {
	subject: string;
	/** The ID token from login, used as `id_token_hint` for RP-initiated logout. */
	idToken?: string;
	expiresAt: number;
}

/** A login attempt waiting for the identity provider's callback. */
export interface PendingLogin {
	nonce: string;
	verifier: string;
	redirectUri: string;
	returnTo: string;
	expiresAt: number;
}

const SESSION_BYTES = 32;
const PENDING_TTL_MS = 10 * 60 * 1000;

/** In-memory sessions and pending logins for one server process. */
export class MemoryAuthStore {
	private readonly sessions = new Map<string, Session>();
	private readonly pending = new Map<string, PendingLogin>();

	constructor(private readonly sessionTtlMs: number) {}

	createSession(subject: string, idToken?: string): string {
		this.prune(this.sessions, (session) => session.expiresAt);
		const id = randomToken(SESSION_BYTES);
		this.sessions.set(id, {
			subject,
			...(idToken === undefined ? {} : { idToken }),
			expiresAt: Date.now() + this.sessionTtlMs,
		});
		return id;
	}

	findSession(id: string): Session | null {
		const session = this.sessions.get(id);
		if (session === undefined) return null;
		if (session.expiresAt <= Date.now()) {
			this.sessions.delete(id);
			return null;
		}
		return session;
	}

	deleteSession(id: string): void {
		this.sessions.delete(id);
	}

	savePending(state: string, login: Omit<PendingLogin, "expiresAt">): void {
		this.prune(this.pending, (item) => item.expiresAt);
		this.pending.set(state, {
			...login,
			expiresAt: Date.now() + PENDING_TTL_MS,
		});
	}

	takePending(state: string): PendingLogin | null {
		const login = this.pending.get(state);
		this.pending.delete(state);
		if (login === undefined || login.expiresAt <= Date.now()) return null;
		return login;
	}

	private prune<T>(map: Map<string, T>, expiry: (item: T) => number): void {
		const now = Date.now();
		for (const [key, item] of map) if (expiry(item) <= now) map.delete(key);
	}
}

export function randomToken(bytes: number): string {
	return crypto.randomBytes(bytes).toString("base64url");
}

export function pkceChallenge(verifier: string): string {
	return crypto.createHash("sha256").update(verifier).digest("base64url");
}
