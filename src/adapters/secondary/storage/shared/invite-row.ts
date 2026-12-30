import { z } from "zod";
import { MEMBER_ROLES } from "../../../../core/domain/member.js";
import type { Invite } from "../../../../core/domain/member.js";
import { CorruptRecordError, parseEnum, recordId } from "./record.js";

/** Invites record DTO. */
export const InviteRecordSchema = z.object({
	email: z.string(),
	role: z.string(),
	created_at: z.string(),
});

export type InviteRecord = z.infer<typeof InviteRecordSchema>;

export function toInviteRecord(invite: Invite): InviteRecord {
	return {
		email: invite.email,
		role: invite.role,
		created_at: invite.createdAt,
	};
}

export function toInvite(record: unknown): Invite {
	const parsed = InviteRecordSchema.safeParse(record);
	if (!parsed.success)
		throw new CorruptRecordError(
			"invites",
			recordId(record),
			parsed.error.message,
		);
	const valid = parsed.data;
	return {
		email: valid.email,
		role: parseEnum(
			"invites",
			valid.email,
			"role",
			valid.role,
			MEMBER_ROLES,
		),
		createdAt: valid.created_at,
	};
}
