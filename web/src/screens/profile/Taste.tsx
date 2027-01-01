import type { Digest } from "../../model/types";
import { Facts } from "./Facts";
import { band, featureList, money } from "./words";

type Stats = Digest["stats"];

export function Numbers({ seen, favorited, rejected }: Stats) {
	const numbers = [
		["Seen", `${seen.viewed}/${seen.total}`],
		["Liked", favorited.count],
		["Rejected", rejected.count],
	];
	return (
		<dl class="numbers">
			{numbers.map(([name, value]) => (
				<div key={name}>
					<dt>{name}</dt>
					<dd>{value}</dd>
				</div>
			))}
		</dl>
	);
}

export function Favourites({ offers }: { offers: Stats["starred"] }) {
	return (
		<section class="profile-section">
			<h3>Favourites</h3>
			{offers.length === 0 ? (
				<p class="about">No favourites yet.</p>
			) : (
				<ul class="rows">
					{offers.map(({ id, price, addressShort }) => (
						<li key={id}>
							<div class="favourite">
								<strong>
									{money(price.amount, price.currency)}
								</strong>
								<span>{addressShort}</span>
							</div>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}

/** What my votes have in common. */
export function Taste({ topFeatures, priceBands, rejected }: Stats) {
	return (
		<section class="profile-section">
			<h3>What you like</h3>
			<Facts
				facts={[
					["Layouts", featureList(topFeatures.layouts)],
					["Bedrooms", featureList(topFeatures.bedrooms)],
					["BER", featureList(topFeatures.ber)],
					[
						"Prices",
						<>
							{band("Liked", priceBands.favorited)}
							<br />
							{band("Overall", priceBands.overall)}
						</>,
					],
					["Rejection reasons", featureList(rejected.reasons)],
				]}
			/>
		</section>
	);
}
