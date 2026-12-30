import { z } from "zod";
import { VERDICT_OUTCOMES } from "../../../../core/domain/verdict.js";
import type { Verdict } from "../../../../core/domain/verdict.js";
import { CorruptRecordError, parseEnum, recordId } from "./record.js";

/** Verdicts record DTO. */
export const VerdictRecordSchema = z.object({
	run_id: z.string(),
	offer_id: z.string(),
	filter_id: z.string(),
	outcome: z.string(),
	reason: z.string(),
});

export type VerdictRecord = z.infer<typeof VerdictRecordSchema>;

export function toVerdict(record: unknown): Verdict {
	const parsed = VerdictRecordSchema.safeParse(record);
	if (!parsed.success)
		throw new CorruptRecordError(
			"verdicts",
			recordId(record),
			parsed.error.message,
		);
	const valid = parsed.data;
	return {
		filterId: valid.filter_id,
		outcome: parseEnum(
			"verdicts",
			valid.offer_id,
			"outcome",
			valid.outcome,
			VERDICT_OUTCOMES,
		),
		reason: valid.reason,
	};
}
