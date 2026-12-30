import type { Dwelling } from "../domain/dwelling.js";
import type { OfferFacts } from "../domain/offer.js";
import type { Profile } from "../schemas/profile.js";

/** Everything a filter may read: the sighting, the place, the profile, and comparables. */
export interface FilterInput {
	offer: OfferFacts;
	dwelling: Dwelling;
	profile: Profile;
	comparables: OfferFacts[];
}

/** A filter's judgment: pass, fail with a reason, or skip (insufficient data). */
export type FilterDecision =
	| { outcome: "pass" }
	| { outcome: "fail"; reason: string }
	| { outcome: "skip"; reason: string };

/** A profile field a filter can consume. */
export type ProfileKey =
	"budget" | "areas" | "layouts" | "bedrooms" | "minSizeM2";

/** A pure judgment over one offer. Implemented by bundled and authored filters. */
export interface FilterPort {
	id: string;
	/** The country this filter is scoped to; unset means generic. */
	country?: string;
	/** The profile fields this filter reads; unset means none. */
	reads?: ProfileKey[];
	evaluate(input: FilterInput): FilterDecision;
}
