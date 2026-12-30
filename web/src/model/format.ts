import type { Home, Layout, Price } from "./types";

export function priceLabel(price: Price): string {
	const amount = new Intl.NumberFormat("en-IE", {
		style: "currency",
		currency: price.currency,
		maximumFractionDigits: 0,
	}).format(price.amount);
	return price.period === "month" ? `${amount}/month` : amount;
}

export function marketLabel(home: Home): string {
	return home.market === "rent" ? "For rent" : "For sale";
}

export function placeLabel(home: Home): string {
	return home.area ? `${home.locality}, ${home.area}` : home.locality;
}

const LAYOUT_NAMES: Record<Layout, string> = {
	apartment: "apartment",
	penthouse: "penthouse",
	studio: "studio",
	duplex: "duplex",
	terrace: "terraced house",
	house: "house",
	other: "home",
};

/** Listings often have no title: compose one from type, rooms and area. */
export function titleOf(home: Home): string {
	if (home.title?.trim()) return home.title.trim();
	const kind = LAYOUT_NAMES[home.layout];
	const where = home.area ?? home.locality;
	const name =
		home.rooms && home.layout !== "studio"
			? `${home.rooms}-room ${kind}`
			: kind.charAt(0).toUpperCase() + kind.slice(1);
	return `${name} in ${where}`;
}

export function floorLabel(floor: number): string {
	if (floor === 0) return "Ground floor";
	const rest = floor % 100;
	const suffix =
		rest >= 11 && rest <= 13
			? "th"
			: (["th", "st", "nd", "rd"][floor % 10] ?? "th");
	return `${floor}${suffix} floor`;
}

const counted = (n: number, noun: string): string =>
	`${n} ${noun}${n === 1 ? "" : "s"}`;

const NUMBERS = ["", "One", "Two", "Three", "Four", "Five", "Six"];

/** A few words for a header: "Three-room flat, Garbatella". */
export function shortName(home: Home): string {
	const kind =
		home.layout === "apartment" ? "flat" : LAYOUT_NAMES[home.layout];
	const rooms = home.layout === "studio" ? 0 : (home.rooms ?? 0);
	const name = rooms
		? `${NUMBERS[rooms] ?? rooms}-room ${kind}`
		: kind.charAt(0).toUpperCase() + kind.slice(1);
	return `${name}, ${home.area ?? home.locality}`;
}

/** The facts line. A missing size or room count is said, never shown as zero. */
export function specsOf(home: Home): string {
	return [
		home.sizeM2 ? `${home.sizeM2} m²` : "size not listed",
		home.rooms ? counted(home.rooms, "room") : "rooms not listed",
		home.bathrooms ? counted(home.bathrooms, "bath") : undefined,
		home.floor === undefined ? undefined : floorLabel(home.floor),
	]
		.filter(Boolean)
		.join(" • ");
}

/** "Anna", "Anna and Bob", "Anna, Bob and Carl". */
export function namesOf(people: { name: string }[]): string {
	return new Intl.ListFormat("en-IE").format(people.map((p) => p.name));
}

/** Listing links come from strangers: only web addresses are allowed through. */
export function safeUrl(url: string | undefined): string | undefined {
	if (!url) return undefined;
	try {
		const parsed = new URL(url);
		return parsed.protocol === "http:" || parsed.protocol === "https:"
			? parsed.href
			: undefined;
	} catch {
		return undefined;
	}
}
