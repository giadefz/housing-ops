/** Finding a place by its name or address, with the search of OpenStreetMap. */

import type { Place } from "./types";

export interface Found {
	/** The whole address, to tell it from the others. */
	address: string;
	place: Place;
}

export function searchUrl(words: string, country: string): string {
	const query = new URLSearchParams({
		format: "jsonv2",
		limit: "5",
		"accept-language": "en",
		q: words,
	});
	if (/^[a-z]{2}$/i.test(country))
		query.set("countrycodes", country.toLowerCase());
	return `https://nominatim.openstreetmap.org/search?${query}`;
}

/** The places in the server's answer; what cannot be read is left out. */
export function readFound(answer: unknown): Found[] {
	if (!Array.isArray(answer)) throw new Error("Not a list of places");
	return answer.flatMap((entry) => {
		const lat = parseFloat(entry?.lat);
		const lng = parseFloat(entry?.lon);
		const address = entry?.display_name;
		if (!Number.isFinite(lat) || !Number.isFinite(lng) || !address)
			return [];
		// A house has no name of its own: "12, Baggot Street".
		const name =
			entry.name || String(address).split(", ").slice(0, 2).join(" ");
		return [{ address, place: { name, lat, lng } }];
	});
}
