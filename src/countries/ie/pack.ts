import { z } from "zod";
import { normalizeText } from "../../core/text.js";
import type { Address, LayoutType } from "../../core/domain/dwelling.js";
import type { CountryPack } from "../../core/domain/country-pack.js";

/** The BER scale (A1 to G), plus the bare letters for sources that drop the sub-grade. */
const berRatings = [
	...["A", "A1", "A2", "A3"],
	...["B", "B1", "B2", "B3"],
	...["C", "C1", "C2", "C3"],
	...["D", "D1", "D2"],
	...["E", "E1", "E2"],
	...["F", "G"],
] as const;

const irishAttributes = z
	.object({
		ber: z.enum(berRatings).optional(),
		eircode: z.string().optional(),
		tenure: z.enum(["freehold", "leasehold"]).optional(),
	})
	.catchall(z.unknown());

const irishLayouts: Record<string, LayoutType> = {
	apartment: "apartment",
	flat: "apartment",
	duplex: "duplex",
	penthouse: "penthouse",
	studio: "studio",
	terrace: "terrace",
	terraced: "terrace",
	"terraced house": "terrace",
	"end of terrace": "terrace",
	house: "house",
	bungalow: "house",
	"semi-d": "house",
	"semi-d house": "house",
	"semi-detached": "house",
	detached: "house",
	townhouse: "house",
	residential: "house",
};

const IRISH_COUNTIES = [
	"Carlow",
	"Cavan",
	"Clare",
	"Cork",
	"Donegal",
	"Dublin",
	"Galway",
	"Kerry",
	"Kildare",
	"Kilkenny",
	"Laois",
	"Leitrim",
	"Limerick",
	"Longford",
	"Louth",
	"Mayo",
	"Meath",
	"Monaghan",
	"Offaly",
	"Roscommon",
	"Sligo",
	"Tipperary",
	"Waterford",
	"Westmeath",
	"Wexford",
	"Wicklow",
] as const;

function normalizeIrishAddress(
	address: Address,
	attributes: Record<string, unknown>,
): string {
	const street = normalizeText(
		normalizeText(address.freeText).replace(/[^a-z0-9 ]/g, " "),
	);
	const eircode = attributes["eircode"];
	const code =
		typeof eircode === "string"
			? eircode.toLowerCase().replace(/\s+/g, "")
			: undefined;
	if (code === undefined || code.length === 0) return street;
	return `${street}|${code}`;
}

/** The postal district of a Dublin home, "Dublin 8" or "Dublin 6W". Elsewhere the locality will do. */
function dublinDistrict(
	address: Address,
	attributes: Record<string, unknown>,
): string | undefined {
	const eircode = attributes["eircode"];
	const district =
		(typeof eircode === "string"
			? /^\s*D(\d{2}|6W)/i.exec(eircode)
			: null) ?? /\bDublin\s*(\d{1,2}|6W)\b/i.exec(address.freeText);
	if (district?.[1] === undefined) return undefined;
	return `Dublin ${district[1].toUpperCase().replace(/^0/, "")}`;
}

function mapIrishLayout(providerTerm: string): LayoutType {
	return irishLayouts[providerTerm.toLowerCase().trim()] ?? "other";
}

/** The Dublin district then the county, or the county alone elsewhere. */
function irishAreas(
	address: Address,
	attributes: Record<string, unknown>,
): string[] {
	const district = dublinDistrict(address, attributes);
	const haystack = [address.freeText, address.locality, address.region]
		.filter((part): part is string => typeof part === "string")
		.join(" ");
	const county = IRISH_COUNTIES.find((name) =>
		new RegExp(`(^|[^a-z])${name}([^a-z]|$)`, "i").test(haystack),
	);
	const areas: string[] = [];
	if (district) areas.push(district);
	if (county) areas.push(county);
	else if (district) areas.push("Dublin");
	return areas;
}

/** Ireland: BER ratings, Eircodes, square meters, euro. */
export const irelandPack: CountryPack = {
	code: "ie",
	attributeSchema: irishAttributes,
	defaultCurrency: "EUR",
	defaultSizeUnit: "m2",
	addressKey: normalizeIrishAddress,
	area: dublinDistrict,
	areas: irishAreas,
	mapLayout: mapIrishLayout,
	defaultProviders: ["daft", "myhome", "rentie"],
};
