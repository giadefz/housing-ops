import { z } from "zod";
import {
	INTERACTION_ACTIONS,
	type Interaction,
} from "../../../../core/domain/analysis.js";
import { CorruptRecordError, parseEnum, recordId } from "./record.js";

/** Interactions record DTO. */
export const InteractionRecordSchema = z.object({
	id: z.string(),
	member_id: z.string(),
	offer_id: z.string(),
	action: z.string(),
	reason: z.string().nullable(),
	created_at: z.string(),
});

export type InteractionRecord = z.infer<typeof InteractionRecordSchema>;

export function toInteractionRecord(
	interaction: Interaction,
): InteractionRecord {
	return {
		id: interaction.id,
		member_id: interaction.memberId,
		offer_id: interaction.offerId,
		action: interaction.action,
		reason: interaction.reason ?? null,
		created_at: interaction.createdAt,
	};
}

export function toInteraction(record: unknown): Interaction {
	const parsed = InteractionRecordSchema.safeParse(record);
	if (!parsed.success)
		throw new CorruptRecordError(
			"interactions",
			recordId(record),
			parsed.error.message,
		);
	const valid = parsed.data;
	return {
		id: valid.id,
		memberId: valid.member_id,
		offerId: valid.offer_id,
		action: parseEnum(
			"interactions",
			valid.id,
			"action",
			valid.action,
			INTERACTION_ACTIONS,
		),
		reason: valid.reason ?? undefined,
		createdAt: valid.created_at,
	};
}
