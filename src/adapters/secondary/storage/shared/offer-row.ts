import { z } from "zod";
import { MARKETS } from "../../../../core/domain/offer.js";
import type {
	Offer,
	OfferFacts,
	Price,
} from "../../../../core/domain/offer.js";
import {
	CorruptRecordError,
	parseEnum,
	requireJson,
	recordId,
} from "./record.js";

/** Offers record DTO. JSON columns are text, absent values are null. */
export const OfferRecordSchema = z.object({
	id: z.string(),
	dwelling_id: z.string(),
	provider: z.string(),
	listing_id: z.string(),
	url: z.string(),
	market: z.string(),
	price: z.string(),
	images: z.string(),
	description: z.string(),
	posted_at: z.string().nullable(),
	fetched_at: z.string(),
});

export type OfferRecord = z.infer<typeof OfferRecordSchema>;

/** An offer without its versions. Versions load separately. */
export type StoredOffer = OfferFacts;

export function toOfferRecord(offer: Offer): OfferRecord {
	return {
		id: offer.id,
		dwelling_id: offer.dwellingId,
		provider: offer.provider,
		listing_id: offer.listingId,
		url: offer.url,
		market: offer.market,
		price: JSON.stringify(offer.price),
		images: JSON.stringify(offer.images),
		description: offer.description,
		posted_at: offer.postedAt ?? null,
		fetched_at: offer.fetchedAt,
	};
}

export function toStoredOffer(record: unknown): StoredOffer {
	const parsed = OfferRecordSchema.safeParse(record);
	if (!parsed.success)
		throw new CorruptRecordError(
			"offers",
			recordId(record),
			parsed.error.message,
		);
	const valid = parsed.data;
	return {
		id: valid.id,
		dwellingId: valid.dwelling_id,
		provider: valid.provider,
		listingId: valid.listing_id,
		url: valid.url,
		market: parseEnum("offers", valid.id, "market", valid.market, MARKETS),
		price: requireJson<Price>("offers", valid.id, "price", valid.price),
		images: requireJson<string[]>(
			"offers",
			valid.id,
			"images",
			valid.images,
		),
		description: valid.description,
		postedAt: valid.posted_at ?? undefined,
		fetchedAt: valid.fetched_at,
	};
}
