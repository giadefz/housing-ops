import type { Digest } from "../../model/types";
import { Facts } from "./Facts";
import { bedroomsOf, locationOf, money, sizeOf } from "./words";

/** What I am looking for. */
export function SearchFacts({ profile }: { profile: Digest["profile"] }) {
	const { market, budget, excludeAreas, minBathrooms } = profile;
	return (
		<section class="profile-section">
			<h3>Your search</h3>
			<Facts
				facts={[
					["Market", market],
					["Budget", money(budget.max, budget.currency)],
					["Location", locationOf(profile)],
					["Excluded areas", excludeAreas?.join(", ") || undefined],
					["Bedrooms", bedroomsOf(profile)],
					[
						"Bathrooms",
						minBathrooms === undefined
							? undefined
							: `at least ${minBathrooms}`,
					],
					["Size", sizeOf(profile)],
				]}
			/>
		</section>
	);
}
