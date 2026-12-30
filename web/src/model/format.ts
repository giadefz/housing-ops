import type { Check, Home, Layout, Price } from "./types";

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

export function dateLabel(iso: string): string {
	return new Intl.DateTimeFormat("en-IE", { dateStyle: "medium" }).format(
		new Date(iso),
	);
}

function pricePerM2(home: Home): string | undefined {
	if (!home.sizeM2) return undefined;
	const amount = Math.round(home.price.amount / home.sizeM2);
	return `${priceLabel({ ...home.price, amount, period: "once" })}/m²`;
}

/** "Down €10,000", or nothing when the price has never moved. */
export function priceMove({ price, prices = [] }: Home): string | undefined {
	const before = prices.at(-2);
	if (!before) return undefined;
	const by = price.amount - before.amount;
	if (by === 0) return undefined;
	const amount = priceLabel({
		...price,
		amount: Math.abs(by),
		period: "once",
	});
	return `${by < 0 ? "Down" : "Up"} ${amount}`;
}

const kindOf = (home: Home): string => home.kind ?? LAYOUT_NAMES[home.layout];

/** The short facts over the photo: only what is known. */
export function chipsOf(home: Home): string[] {
	return [
		kindOf(home),
		home.rooms ? counted(home.rooms, "bed") : undefined,
		home.bathrooms ? counted(home.bathrooms, "bath") : undefined,
		home.sizeM2 ? `${home.sizeM2} m²` : undefined,
		pricePerM2(home),
		home.energyClass && `BER ${home.energyClass}`,
		home.floor === undefined ? undefined : floorLabel(home.floor),
		home.yearBuilt && `Built ${home.yearBuilt}`,
		priceMove(home),
	].filter((chip): chip is string => Boolean(chip));
}

/** Everything known about a home, name and value. What a buyer expects to find is said when missing. */
export function factsOf(home: Home): [name: string, value: string][] {
	const facts: [string, string | number | undefined][] = [
		["Type", kindOf(home)],
		["Size", home.sizeM2 ? `${home.sizeM2} m²` : "not listed"],
		["Price per m²", pricePerM2(home)],
		["Bedrooms", home.rooms ?? "not listed"],
		["Bathrooms", home.bathrooms ?? "not listed"],
		["Energy rating (BER)", home.energyClass ?? "not listed"],
		[
			"Floor",
			home.floor === undefined ? undefined : floorLabel(home.floor),
		],
		["Floors in the building", home.floorsTotal],
		["Built", home.yearBuilt],
		["Listed", home.postedAt && dateLabel(home.postedAt)],
		["First seen", home.firstSeen && dateLabel(home.firstSeen)],
		["Last checked", home.lastSeen && dateLabel(home.lastSeen)],
		["Listing", home.listingId && `${home.provider} ${home.listingId}`],
	];
	return facts.flatMap(([name, value]) =>
		value === undefined || value === "" ? [] : [[name, String(value)]],
	);
}

/** "Budget", or "Size: size unknown" when the rule had something to say. */
export function checkLabel({ rule, reason }: Check): string {
	const name = rule.charAt(0).toUpperCase() + rule.slice(1);
	return reason ? `${name}: ${reason}` : name;
}

/** Degrees around the home that the small map shows: a few streets. */
const AROUND = { lat: 0.0035, lng: 0.009 };

/** Where the home is: a small map to show in a frame, and the page of the big one. */
export function mapOf({
	position,
}: Home): { frame: string; page: string } | undefined {
	if (!position) return undefined;
	const { lat, lng } = position;
	const site = "https://www.openstreetmap.org";
	const frame = new URLSearchParams({
		bbox: [
			lng - AROUND.lng,
			lat - AROUND.lat,
			lng + AROUND.lng,
			lat + AROUND.lat,
		].join(),
		layer: "mapnik",
		marker: `${lat},${lng}`,
	});
	return {
		frame: `${site}/export/embed.html?${frame}`,
		page: `${site}/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`,
	};
}
