/** Member roles. Single source for the role union. */
export const MEMBER_ROLES = ["admin", "member"] as const;

/** What a member may do: own the world, or just search within it. */
export type MemberRole = (typeof MEMBER_ROLES)[number];

/** One person attached to the instance. */
export interface Member {
	id: string;
	name: string;
	role: MemberRole;
	createdAt: string;
}

/** One pending invitation: an email and the role it grants on first login. */
export interface Invite {
	email: string;
	role: MemberRole;
	createdAt: string;
}

/** A verified external identity: the subject plus optional profile facts from the identity provider. */
export interface Identity {
	subject: string;
	email?: string;
	name?: string;
}

/** The built-in member the local CLI acts as. */
export const DEFAULT_MEMBER_ID = "local";

/** Normalizes an email for invites and identity matching. Null when blank. */
export function normalizeEmail(email: string | undefined): string | null {
	if (email === undefined) return null;
	const normalized = email.trim().toLowerCase();
	return normalized.length === 0 ? null : normalized;
}

/** Builds the built-in member record. */
export function defaultMember(createdAt: string): Member {
	return { id: DEFAULT_MEMBER_ID, name: "Local", role: "admin", createdAt };
}
