import type { Digest, FeatureCount, PriceStats } from "../../model/types";

type SearchProfile = Digest["profile"];

export function money(amount: number, currency: string): string {
	return new Intl.NumberFormat("en-IE", {
		style: "currency",
		currency,
		maximumFractionDigits: 0,
	}).format(amount);
}

export function band(label: string, stats: PriceStats | null): string {
	if (stats === null) return `${label}: not enough data`;
	return `${label}: ${stats.min} – ${stats.max} (median ${stats.median})`;
}

export function featureList(counts: FeatureCount[]): string {
	if (counts.length === 0) return "not enough data";
	return counts.map((entry) => `${entry.value} (${entry.count})`).join(", ");
}

export function bedroomsOf({ bedrooms }: SearchProfile): string {
	if (bedrooms === undefined) return "any";
	return `${bedrooms.min ?? "any"}–${bedrooms.max ?? "any"}`;
}

export function locationOf(profile: SearchProfile): string {
	const { maxDistanceKm, office, areas } = profile;
	if (maxDistanceKm !== undefined && office !== undefined)
		return `within ${maxDistanceKm} km of ${office.label}`;
	return areas.length === 0 ? "anywhere" : areas.join(", ");
}

/** Undefined when the profile asks for no size. */
export function sizeOf(profile: SearchProfile): string | undefined {
	const { minSizeM2, minSizeCenterM2, cityCenterKm } = profile;
	if (minSizeM2 === undefined) return undefined;
	const least = `at least ${minSizeM2} m²`;
	return minSizeCenterM2 !== undefined && cityCenterKm !== undefined
		? `${least} (${minSizeCenterM2} m² within ${cityCenterKm} km of the office)`
		: least;
}
