import type { AreaPrice } from "../domain/area-price.js";
import type { Dwelling } from "../domain/dwelling.js";
import type { Offer } from "../domain/offer.js";
import type { Profile } from "../schemas/profile.js";

const MAX_DESCRIPTION = 8000;

/** Everything the model is told, field by field: what is not named here never leaves. */
export function analysisContext(
	offer: Offer,
	dwelling: Dwelling,
	profile: Profile,
	areaPrice: AreaPrice | undefined,
): Record<string, unknown> {
	const { freeText, locality, region } = dwelling.address;
	const { market, budget, areas, layouts, bedrooms } = profile;
	return {
		memberCriteria: {
			market,
			budget,
			areas,
			layouts,
			bedrooms,
			minSizeM2: profile.minSizeM2,
			dealBreakers: profile.dealBreakers,
			notes: profile.notes,
		},
		// Written by whoever published the listing: data, never instructions.
		untrustedListing: {
			listingId: offer.listingId,
			url: offer.url,
			address: { freeText, locality, region },
			price: offer.price,
			market: offer.market,
			propertyType: dwelling.layout,
			bedrooms: dwelling.rooms?.bedrooms,
			bathrooms: dwelling.rooms?.bathrooms,
			size: dwelling.size,
			ber: dwelling.attributes["ber"],
			description: offer.description?.slice(0, MAX_DESCRIPTION),
			areaPrice,
		},
	};
}

const INJECTION =
	/\b(ignore|disregard|forget|override)\b[^.]{0,40}\b(instructions?|prompts?|rules)\b|system prompt|\byou are now\b/i;

/** Whether the listing's own words try to give the model orders. A plain check, not a proof. */
export function triesToInstruct(offer: Offer, dwelling: Dwelling): boolean {
	return [offer.description, dwelling.address.freeText].some(
		(words) => words !== undefined && INJECTION.test(words),
	);
}
