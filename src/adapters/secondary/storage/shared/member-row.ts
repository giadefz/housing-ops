import { z } from "zod";
import { MEMBER_ROLES } from "../../../../core/domain/member.js";
import type { Member } from "../../../../core/domain/member.js";
import { CorruptRecordError, parseEnum, recordId } from "./record.js";

/** Members record DTO. */
export const MemberRecordSchema = z.object({
	id: z.string(),
	name: z.string(),
	role: z.string(),
	created_at: z.string(),
});

export type MemberRecord = z.infer<typeof MemberRecordSchema>;

export function toMemberRecord(member: Member): MemberRecord {
	return {
		id: member.id,
		name: member.name,
		role: member.role,
		created_at: member.createdAt,
	};
}

export function toMember(record: unknown): Member {
	const parsed = MemberRecordSchema.safeParse(record);
	if (!parsed.success)
		throw new CorruptRecordError(
			"members",
			recordId(record),
			parsed.error.message,
		);
	const valid = parsed.data;
	return {
		id: valid.id,
		name: valid.name,
		role: parseEnum("members", valid.id, "role", valid.role, MEMBER_ROLES),
		createdAt: valid.created_at,
	};
}
