import { useState } from "preact/hooks";
import { play, setSounds, soundsOn } from "../fx/play";
import type {
	Digest,
	FeatureCount,
	Place,
	Position,
	PriceStats,
	ScanResult,
} from "../model/types";
import { turnPushOff } from "../pwa/push";
import { Install, Notifications } from "../ui/AppSettings";
import { PlacePicker } from "./PlacePicker";
import { useScan } from "../ui/useScan";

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
	onScan,
}: {
	digest: Digest;
	/** A home of the deck: where the map opens while there is no place. */
	near?: Position;
	onPlace: (place: Place | null) => Promise<void>;
	onScan: () => Promise<ScanResult>;
}) {
	const { profile, stats } = digest;
	const { scanning, scanMessage, runScan } = useScan(onScan);
	const bedrooms =
		profile.bedrooms === undefined
			? "any"
			: `${profile.bedrooms.min ?? "any"}–${profile.bedrooms.max ?? "any"}`;
	const location =
		profile.maxDistanceKm !== undefined && profile.office !== undefined
			? `within ${profile.maxDistanceKm} km of ${profile.office.label}`
			: profile.areas.length === 0
				? "anywhere"
				: profile.areas.join(", ");
	const size =
		profile.minSizeM2 === undefined
			? null
			: profile.minSizeCenterM2 !== undefined &&
				  profile.cityCenterKm !== undefined
				? `at least ${profile.minSizeM2} m² (${profile.minSizeCenterM2} m² within ${profile.cityCenterKm} km of the office)`
				: `at least ${profile.minSizeM2} m²`;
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
						<dt>Location</dt>
						<dd>{location}</dd>
					</div>
					{profile.excludeAreas === undefined ||
					profile.excludeAreas.length === 0 ? null : (
						<div>
							<dt>Excluded areas</dt>
							<dd>{profile.excludeAreas.join(", ")}</dd>
						</div>
					)}
					<div>
						<dt>Bedrooms</dt>
						<dd>{bedrooms}</dd>
					</div>
					{profile.minBathrooms === undefined ? null : (
						<div>
							<dt>Bathrooms</dt>
							<dd>at least {profile.minBathrooms}</dd>
						</div>
					)}
					{size === null ? null : (
						<div>
							<dt>Size</dt>
							<dd>{size}</dd>
						</div>
					)}
				</dl>
			</section>
			<PlacePicker
				place={profile.place ?? undefined}
				near={near}
				country={profile.country}
				onSave={onPlace}
			/>
			<section class="profile-section">
				<h3>New homes</h3>
				<p class="about">
					Fetch new listings from your providers and add matching ones
					to your feed.
				</p>
				<button
					type="button"
					class="primary scan"
					disabled={scanning}
					onClick={() => void runScan()}
				>
					{scanning ? "Scanning…" : "Scan for new homes"}
				</button>
				{scanMessage && (
					<p class="about scan-message" role="status">
						{scanMessage}
					</p>
				)}
			</section>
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
			<Install />
			<Notifications />
			<Sounds />
			<form
				method="post"
				action="/auth/logout"
				onSubmit={(event) => {
					// Whoever signs in next on this device must not get my news.
					event.preventDefault();
					const form = event.currentTarget;
					void turnPushOff()
						.catch(() => {})
						.then(() => form.submit());
				}}
			>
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
