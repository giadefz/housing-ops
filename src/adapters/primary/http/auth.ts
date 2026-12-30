import type { IncomingMessage, ServerResponse } from "node:http";
import { MEMBER_ROLES, type MemberRole } from "../../../core/domain/member.js";

/** The authenticated caller of one HTTP request. */
export interface Actor {
	memberId: string;
	role: MemberRole;
}

/** The one seam every HTTP route authenticates through. */
export interface Authenticator {
	/** Resolves the caller, or null when the request carries no valid identity. */
	authenticate(request: IncomingMessage): Promise<Actor | null>;
}

/** Handles browser login/logout routes; returns true when the request was consumed. */
export interface AuthFlow {
	handle(
		request: IncomingMessage,
		response: ServerResponse,
		url: URL,
		meta: import("./respond.js").ResponseMeta,
	): Promise<boolean>;
}

const MEMBER_HEADER = "x-housing-ops-member";
const ROLE_HEADER = "x-housing-ops-role";

/** Development-only header identity. Replace with Keycloak in M2c. */
export const devHeaderAuthenticator: Authenticator = {
	async authenticate(request: IncomingMessage): Promise<Actor | null> {
		const memberId = headerValue(request, MEMBER_HEADER);
		const role = headerValue(request, ROLE_HEADER);
		if (memberId === null || role === null) return null;
		if (!isMemberRole(role)) return null;
		return { memberId, role };
	},
};

function headerValue(request: IncomingMessage, name: string): string | null {
	const value = request.headers[name];
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	return trimmed.length === 0 ? null : trimmed;
}

function isMemberRole(value: string): value is MemberRole {
	return (MEMBER_ROLES as readonly string[]).includes(value);
}
