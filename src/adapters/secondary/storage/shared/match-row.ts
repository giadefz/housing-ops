import { z } from "zod";
import { USER_STATUSES } from "../../../../core/domain/decision.js";
import type { MatchedOffer } from "../../../../core/ports/store.port.js";
import { toSummary } from "./queue-row.js";
import { CorruptRecordError, parseEnum } from "./record.js";

const MatchRecordSchema = z.object({
	other_id: z.string(),
	other_name: z.string(),
	other_status: z.string(),
});

/** Folds match records, one per offer and other member, into one entry per offer in record order. */
export function toMatches(records: unknown[]): MatchedOffer[] {
	const matches = new Map<string, MatchedOffer>();
	for (const record of records) {
		const offer = toSummary(record);
		const parsed = MatchRecordSchema.safeParse(record);
		if (!parsed.success)
			throw new CorruptRecordError(
				"matches",
				offer.id,
				parsed.error.message,
			);
		const match = matches.get(offer.id) ?? { offer, likedBy: [] };
		match.likedBy.push({
			memberId: parsed.data.other_id,
			name: parsed.data.other_name,
			userStatus: parseEnum(
				"matches",
				offer.id,
				"other_status",
				parsed.data.other_status,
				USER_STATUSES,
			),
		});
		matches.set(offer.id, match);
	}
	return [...matches.values()];
}
