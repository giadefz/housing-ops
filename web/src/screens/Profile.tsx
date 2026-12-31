import { useState } from "preact/hooks";
import { play, setSounds, soundsOn } from "../fx/play";
import type {
	Digest,
	FeatureCount,
	Place,
	Position,
	PriceStats,
} from "../model/types";
import { PlacePicker } from "./PlacePicker";

function money(amount: number, currency: string): string {
	return new Intl.NumberFormat("en-IE", {
		style: "currency",
		currency,
		maximumFractionDigits: 0,
	}).format(amount);
}

function band(label: string, stats: PriceStats | null): string {
	if (stats === null) return `${label}: not enough data`;
	return `${label}: ${stats.min} – ${stats.max} (median ${stats.median})`;
}

function featureList(counts: FeatureCount[]): string {
	if (counts.length === 0) return "not enough data";
	return counts.map((entry) => `${entry.value} (${entry.count})`).join(", ");
}

export function Profile({
	digest,
	near,
	onPlace,
}: {
	digest: Digest;
	/** A home of the deck: where the map opens while there is no place. */
	near?: Position;
	onPlace: (place: Place | null) => Promise<void>;
}) {
	const { profile, stats } = digest;
	const bedrooms =
		profile.bedrooms === undefined
			? "any"
			: `${profile.bedrooms.min ?? "any"}–${profile.bedrooms.max ?? "any"}`;
	return (
		<main class="page profile">
			<h2 tabIndex={-1}>Profile</h2>
			<dl class="numbers">
				<div>
					<dt>Seen</dt>
					<dd>
						{stats.seen.viewed}/{stats.seen.total}
					</dd>
				</div>
				<div>
					<dt>Favourited</dt>
					<dd>{stats.favorited.count}</dd>
				</div>
				<div>
					<dt>Rejected</dt>
					<dd>{stats.rejected.count}</dd>
				</div>
			</dl>
			<section class="profile-section">
				<h3>Your search</h3>
				<dl class="facts">
					<div>
						<dt>Market</dt>
						<dd>{profile.market}</dd>
					</div>
					<div>
						<dt>Budget</dt>
						<dd>
							{money(profile.budget.max, profile.budget.currency)}
						</dd>
					</div>
					<div>
						<dt>Areas</dt>
						<dd>
							{profile.areas.length === 0
								? "anywhere"
								: profile.areas.join(", ")}
						</dd>
					</div>
					<div>
						<dt>Bedrooms</dt>
						<dd>{bedrooms}</dd>
					</div>
				</dl>
			</section>
			<PlacePicker
				place={profile.place ?? undefined}
				near={near}
				country={profile.country}
				onSave={onPlace}
			/>
			<section class="profile-section">
				<h3>Favourites</h3>
				{stats.favorited.offers.length === 0 ? (
					<p class="about">No favourites yet.</p>
				) : (
					<ul class="rows">
						{stats.favorited.offers.map((offer) => (
							<li key={offer.id}>
								<div class="favourite">
									<strong>
										{money(
											offer.price.amount,
											offer.price.currency,
										)}
									</strong>
									<span>{offer.addressShort}</span>
								</div>
							</li>
						))}
					</ul>
				)}
			</section>
			<section class="profile-section">
				<h3>What you like</h3>
				<dl class="facts">
					<div>
						<dt>Layouts</dt>
						<dd>{featureList(stats.topFeatures.layouts)}</dd>
					</div>
					<div>
						<dt>Bedrooms</dt>
						<dd>{featureList(stats.topFeatures.bedrooms)}</dd>
					</div>
					<div>
						<dt>BER</dt>
						<dd>{featureList(stats.topFeatures.ber)}</dd>
					</div>
					<div>
						<dt>Prices</dt>
						<dd>
							{band("Favourites", stats.priceBands.favorited)}
							<br />
							{band("Overall", stats.priceBands.overall)}
						</dd>
					</div>
					<div>
						<dt>Rejection reasons</dt>
						<dd>{featureList(stats.rejected.reasons)}</dd>
					</div>
				</dl>
			</section>
			<Sounds />
			<form method="post" action="/auth/logout">
				<button type="submit" class="secondary">
					Sign out
				</button>
			</form>
		</main>
	);
}

function Sounds() {
	const [on, setOn] = useState(soundsOn);
	return (
		<label class="sounds">
			<input
				type="checkbox"
				role="switch"
				checked={on}
				onChange={(event) => {
					const next = event.currentTarget.checked;
					setSounds(next);
					setOn(next);
					// The answer to the switch is a sound.
					play("yes");
				}}
			/>
			Sounds
		</label>
	);
}
