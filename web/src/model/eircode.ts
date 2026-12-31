/** The three characters of the area (D6W is the one that ends with a letter), then the four of the home. */
const EIRCODE =
	/\b(D6W|[AC-FHKNPRTV-Y]\d{2})[ \u00a0-]?([\dAC-FHKNPRTV-Y]{4})\b/gi;

/** Every Eircode written in a text, once each, as "D08 XY12". */
function eircodesIn(text: string, plain: boolean): string[] {
	const found = [...text.matchAll(EIRCODE)]
		// Among other words "D24 1200 sq ft" and "D24 area" are not Eircodes.
		.filter(
			([, , home]) => !plain || (/\d/.test(home!) && /\D/.test(home!)),
		)
		.map(([, area, home]) => `${area} ${home}`.toUpperCase());
	return [...new Set(found)];
}

/**
 * The Eircodes of a listing. The one of the address is the home's; without it, all those of the
 * description, since one of them may be of the agent's office.
 */
export function eircodesOf(
	stated: unknown,
	address: string,
	description: string,
): string[] {
	const own = typeof stated === "string" ? eircodesIn(stated, false) : [];
	if (own.length > 0) return own.slice(0, 1);
	const written = eircodesIn(address, true);
	// An address ends with its Eircode.
	return written.length > 0
		? written.slice(-1)
		: eircodesIn(description, true);
}
