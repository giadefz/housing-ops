import { z } from "zod";
import type { OfferVersion, Price } from "../../../../core/domain/offer.js";
import {
	CorruptRecordError,
	parseJson,
	requireJson,
	recordId,
} from "./record.js";

/** Offer versions record DTO. */
export const OfferVersionRecordSchema = z.object({
	offer_id: z.string(),
	version: z.number(),
	fetched_at: z.string(),
	price: z.string(),
	payload: z.string().nullable(),
});

export type OfferVersionRecord = z.infer<typeof OfferVersionRecordSchema>;

export function toOfferVersionRecord(
	offerId: string,
	version: OfferVersion,
): OfferVersionRecord {
	return {
		offer_id: offerId,
		version: version.version,
		fetched_at: version.fetchedAt,
		price: JSON.stringify(version.price),
		payload:
			version.payload === undefined
				? null
				: JSON.stringify(version.payload),
	};
}

export function toOfferVersion(record: unknown): OfferVersion {
	const parsed = OfferVersionRecordSchema.safeParse(record);
	if (!parsed.success)
		throw new CorruptRecordError(
			"offer_versions",
			recordId(record),
			parsed.error.message,
		);
	const valid = parsed.data;
	return {
		version: valid.version,
		fetchedAt: valid.fetched_at,
		price: requireJson<Price>(
			"offer_versions",
			valid.offer_id,
			"price",
			valid.price,
		),
		payload: parseJson<unknown>(
			"offer_versions",
			valid.offer_id,
			"payload",
			valid.payload,
		),
	};
}
