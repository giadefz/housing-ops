import type { CountryPack } from "./country-pack.js";
import {
	toSquareMeters,
	type Address,
	type Attributes,
	type Size,
} from "./dwelling.js";
import type { Market, Price } from "./offer.js";

/** Under this many homes an area says nothing about what is usual there. */
const FEWEST_HOMES = 5;
/** Within this share of the median a price is the usual one. */
const USUAL = 0.1;

/** What a home costs, how big it is, and where it is. */
export interface PricedHome {
	dwellingId: string;
	market: Market;
	price: Price;
	size?: Size;
	address: Address;
	attributes: Attributes;
}

/** The price per square meter of a home against the homes of its area, same market and currency. */
export interface AreaPrice {
	area: string;
	perM2: number;
	/** The median of the area: a listing with a wrong size does not move it. */
	areaPerM2: number;
	/** How many homes the median comes from. */
	homes: number;
	level: "low" | "usual" | "high";
}

/** The usual price per square meter of each area. Computed once, then looked up. */
export type AreaMedians = Map<string, { median: number; homes: number }>;

/** The area prices are compared in: the pack's own, or else the locality or region of the address. */
function areaOf(home: PricedHome, pack: CountryPack): string | undefined {
	const { address, attributes } = home;
	const names = [
		pack.area?.(address, attributes),
		address.locality,
		address.region,
	];
	return names.map((name) => name?.trim()).find(Boolean);
}

function perM2Of({ price, size }: PricedHome): number | undefined {
	if (size === undefined || price.amount <= 0) return undefined;
	return price.amount / toSquareMeters(size);
}

const keyOf = (area: string, { market, price }: PricedHome): string =>
	[market, price.currency, price.period, area.toLowerCase()].join("|");

/** Groups homes by area. A home listed twice counts once, as listed last. */
export function areaMedians(
	homes: PricedHome[],
	pack: CountryPack,
): AreaMedians {
	const groups = new Map<string, Map<string, number>>();
	for (const home of homes) {
		const area = areaOf(home, pack);
		const perM2 = perM2Of(home);
		if (area === undefined || perM2 === undefined) continue;
		const key = keyOf(area, home);
		const group = groups.get(key) ?? new Map<string, number>();
		groups.set(key, group.set(home.dwellingId, perM2));
	}
	return new Map(
		[...groups].map(([key, group]) => [
			key,
			{ median: median([...group.values()]), homes: group.size },
		]),
	);
}

/** Compares a home with its area. Undefined when its size, or enough of the area, is unknown. */
export function compareWithArea(
	home: PricedHome,
	medians: AreaMedians,
	pack: CountryPack,
): AreaPrice | undefined {
	const area = areaOf(home, pack);
	const perM2 = perM2Of(home);
	if (area === undefined || perM2 === undefined) return undefined;
	const known = medians.get(keyOf(area, home));
	if (known === undefined || known.homes < FEWEST_HOMES) return undefined;
	const ratio = perM2 / known.median;
	return {
		area,
		perM2: toCents(perM2),
		areaPerM2: toCents(known.median),
		homes: known.homes,
		level: ratio > 1 + USUAL ? "high" : ratio < 1 - USUAL ? "low" : "usual",
	};
}

const toCents = (amount: number): number => Math.round(amount * 100) / 100;

function median(values: number[]): number {
	const sorted = values.sort((a, b) => a - b);
	const middle = sorted.length / 2;
	const low = sorted[Math.ceil(middle) - 1] ?? 0;
	const high = sorted[Math.floor(middle)] ?? 0;
	return (low + high) / 2;
}
