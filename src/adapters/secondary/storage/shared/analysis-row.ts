import { z } from "zod";
import {
	ANALYSIS_AUTHORS,
	ANALYSIS_TIERS,
	ANALYSIS_VERDICTS,
	type Analysis,
} from "../../../../core/domain/analysis.js";
import {
	CorruptRecordError,
	parseEnum,
	parseJson,
	requireJson,
	recordId,
} from "./record.js";

/** Analyses record DTO. JSON columns are text, absent values are null. */
export const AnalysisRecordSchema = z.object({
	id: z.string(),
	member_id: z.string(),
	offer_id: z.string(),
	tier: z.string(),
	verdict: z.string(),
	reason: z.string(),
	pros: z.string(),
	cons: z.string(),
	price_assessment: z.string().nullable(),
	red_flags: z.string().nullable(),
	recommendation: z.string().nullable(),
	confidence: z.number().nullable(),
	author: z.string(),
	created_at: z.string(),
});

export type AnalysisRecord = z.infer<typeof AnalysisRecordSchema>;

export function toAnalysisRecord(analysis: Analysis): AnalysisRecord {
	return {
		id: analysis.id,
		member_id: analysis.memberId,
		offer_id: analysis.offerId,
		tier: analysis.tier,
		verdict: analysis.verdict,
		reason: analysis.reason,
		pros: JSON.stringify(analysis.pros),
		cons: JSON.stringify(analysis.cons),
		price_assessment: analysis.priceAssessment ?? null,
		red_flags:
			analysis.redFlags === undefined
				? null
				: JSON.stringify(analysis.redFlags),
		recommendation: analysis.recommendation ?? null,
		confidence: analysis.confidence ?? null,
		author: analysis.author,
		created_at: analysis.createdAt,
	};
}

export function toAnalysis(record: unknown): Analysis {
	const parsed = AnalysisRecordSchema.safeParse(record);
	if (!parsed.success)
		throw new CorruptRecordError(
			"analyses",
			recordId(record),
			parsed.error.message,
		);
	const valid = parsed.data;
	return {
		id: valid.id,
		memberId: valid.member_id,
		offerId: valid.offer_id,
		tier: parseEnum(
			"analyses",
			valid.id,
			"tier",
			valid.tier,
			ANALYSIS_TIERS,
		),
		verdict: parseEnum(
			"analyses",
			valid.id,
			"verdict",
			valid.verdict,
			ANALYSIS_VERDICTS,
		),
		reason: valid.reason,
		pros: requireJson<string[]>("analyses", valid.id, "pros", valid.pros),
		cons: requireJson<string[]>("analyses", valid.id, "cons", valid.cons),
		priceAssessment: valid.price_assessment ?? undefined,
		redFlags: parseJson<string[]>(
			"analyses",
			valid.id,
			"red_flags",
			valid.red_flags,
		),
		recommendation: valid.recommendation ?? undefined,
		confidence: valid.confidence ?? undefined,
		author: parseEnum(
			"analyses",
			valid.id,
			"author",
			valid.author,
			ANALYSIS_AUTHORS,
		),
		createdAt: valid.created_at,
	};
}
