import { z } from "zod";
import {
	MARKET_STATUSES,
	USER_STATUSES,
	type Decision,
} from "../../../../core/domain/decision.js";
import { CorruptRecordError, parseEnum } from "./record.js";

/** Decisions record DTO. */
export const DecisionRecordSchema = z.object({
	member_id: z.string(),
	offer_id: z.string(),
	market_status: z.string().nullable(),
	user_status: z.string(),
});

export type DecisionRecord = z.infer<typeof DecisionRecordSchema>;

export function toDecisionRecord(decision: Decision): DecisionRecord {
	return {
		member_id: decision.memberId,
		offer_id: decision.offerId,
		market_status: decision.marketStatus ?? null,
		user_status: decision.userStatus,
	};
}

export function toDecision(record: unknown): Decision {
	const parsed = DecisionRecordSchema.safeParse(record);
	if (!parsed.success)
		throw new CorruptRecordError(
			"decisions",
			decisionKey(record),
			parsed.error.message,
		);
	const valid = parsed.data;
	const marketStatus =
		valid.market_status === null
			? undefined
			: parseEnum(
					"decisions",
					decisionKey(record),
					"market_status",
					valid.market_status,
					MARKET_STATUSES,
				);
	return {
		memberId: valid.member_id,
		offerId: valid.offer_id,
		userStatus: parseEnum(
			"decisions",
			decisionKey(record),
			"user_status",
			valid.user_status,
			USER_STATUSES,
		),
		...(marketStatus === undefined ? {} : { marketStatus }),
	};
}

function decisionKey(record: unknown): string {
	if (
		typeof record === "object" &&
		record !== null &&
		"member_id" in record &&
		"offer_id" in record
	) {
		const { member_id, offer_id } = record as Record<string, unknown>;
		return `${String(member_id)}:${String(offer_id)}`;
	}
	return "unknown";
}
