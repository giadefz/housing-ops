import { normalizeText } from "../text.js";
import type { FilterPort } from "../ports/filter.port.js";

/** Passes when the address names one of the profile areas. Skips when the address is empty. */
export const locationFilter: FilterPort = {
	id: "location",
	reads: ["areas"],
	evaluate({ dwelling, profile }) {
		if (profile.areas.length === 0) return { outcome: "pass" };
		const address = normalizeText(dwelling.address.freeText);
		if (address.length === 0)
			return { outcome: "skip", reason: "address unknown" };
		const matched = profile.areas.some((area) =>
			namesArea(address, normalizeText(area)),
		);
		if (matched) return { outcome: "pass" };
		return {
			outcome: "fail",
			reason: `not in ${profile.areas.join(", ")}`,
		};
	},
};

/** Finds the area anywhere in the address. An area ending in a digit must end there: "Dublin 1" is not "Dublin 15". */
function namesArea(address: string, area: string): boolean {
	if (!/\d$/.test(area)) return address.includes(area);
	return address
		.split(area)
		.slice(1)
		.some((rest) => !/^\d/.test(rest));
}
