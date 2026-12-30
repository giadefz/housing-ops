import {
	normalizeEmail,
	type Identity,
	type Invite,
	type Member,
} from "../domain/member.js";
import { InvalidInviteError } from "../errors/member.js";
import type { ClockPort } from "../ports/clock.port.js";
import type { OfferStorePort } from "../ports/store.port.js";
import type { InviteInput } from "../schemas/requests.js";

/** One request to invite an email into the instance. */
export interface InviteRequest {
	store: OfferStorePort;
	clock: ClockPort;
	input: InviteInput;
}

/** Writes a pending invitation; an existing email keeps its invite with the new role. */
export async function inviteMember(request: InviteRequest): Promise<Invite> {
	const email = normalizeEmail(request.input.email);
	if (email === null) throw new InvalidInviteError("email is empty");
	const invite: Invite = {
		email,
		role: request.input.role,
		createdAt: request.clock.now(),
	};
	await request.store.saveInvite(invite);
	return invite;
}

/** Lists bound members and pending invitations. */
export async function listMemberDirectory(request: {
	store: OfferStorePort;
}): Promise<{ members: Member[]; invites: Invite[] }> {
	return {
		members: await request.store.listMembers(),
		invites: await request.store.listInvites(),
	};
}

/** Resolves a verified identity, consuming an invite on a member's first login. */
export async function resolveIdentity(request: {
	store: OfferStorePort;
	clock: ClockPort;
	identity: Identity;
}): Promise<Member | null> {
	return request.store.resolveMemberIdentity(
		request.identity,
		request.clock.now(),
	);
}
