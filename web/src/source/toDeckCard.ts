import { eircodesOf } from "../model/eircode";
import type { Check, DeckCard, Home, Note, Photo } from "../model/types";
import type { ApiOfferDetail } from "./api";

const SQUARE_METRES_IN_A_FOOT = 0.092903;

const PLACEHOLDER_DRAWING = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><rect width="640" height="480" fill="#f6e3df"/><path d="M180 260l140-110 140 110v130H180z" fill="#fff" stroke="#1e293b" stroke-width="10" stroke-linejoin="round"/><path d="M140 270L320 130l180 140" fill="none" stroke="#1e293b" stroke-width="10" stroke-linecap="round"/><rect x="300" y="310" width="40" height="80" fill="#ff5a5f"/></svg>',
)}`;

export const wantsViewing = ({ userStatus }: { userStatus: string }): boolean =>
	userStatus === "viewing_requested";

/** The card of the app, from what the API says of an offer. */
export function toDeckCard(detail: ApiOfferDetail): DeckCard {
	const { decision } = detail;
	return {
		home: homeOf(detail),
		viewingRequested: decision !== undefined && wantsViewing(decision),
		judged: decision?.marketStatus !== undefined,
		checks: checksOf(detail.verdicts),
		notes: notesOf(detail.analyses),
	};
}

function homeOf({ offer, dwelling, areaPrice }: ApiOfferDetail): Home {
	const { address, attributes, rooms } = dwelling;
	const title = address.freeText;
	const versions = offer.versions ?? [];
	return {
		id: offer.id,
		title,
		market: offer.market,
		price: offer.price,
		url: offer.url,
		description: offer.description,
		postedAt: offer.postedAt,
		locality: localityOf(address),
		layout: dwelling.layout,
		sizeM2: squareMetres(dwelling.size),
		areaPrice,
		rooms: rooms?.bedrooms,
		bathrooms: rooms?.bathrooms,
		floor: dwelling.floor,
		energyClass: textOf(attributes["ber"]),
		eircodes: eircodesOf(attributes["eircode"], title, offer.description),
		kind: textOf(attributes["propertyType"]),
		yearBuilt: dwelling.yearBuilt,
		floorsTotal: dwelling.floorsTotal,
		position: address.geo,
		provider: offer.provider,
		listingId: offer.listingId,
		firstSeen: versions[0]?.fetchedAt,
		lastSeen: offer.fetchedAt,
		prices: pricesOf(versions),
		photos: photosOf(offer.images, title),
	};
}

function localityOf({
	locality,
	region,
}: ApiOfferDetail["dwelling"]["address"]): string {
	return (
		[locality, region]
			.filter((part) => part !== undefined && part.length > 0)
			.join(", ") || "Ireland"
	);
}

function squareMetres(
	size: ApiOfferDetail["dwelling"]["size"],
): number | undefined {
	if (!size) return undefined;
	return Math.round(
		size.unit === "m2" ? size.value : size.value * SQUARE_METRES_IN_A_FOOT,
	);
}

function textOf(value: unknown): string | undefined {
	return typeof value === "string" ? value : undefined;
}

/** A rule is checked again at every scan: the last word counts. */
function checksOf(verdicts: ApiOfferDetail["verdicts"]): Check[] {
	return [
		...new Map(
			verdicts?.map(({ filterId, outcome, reason }) => [
				filterId,
				{ rule: filterId, outcome, reason },
			]),
		).values(),
	];
}

/** What an agent wrote, the newest first. */
function notesOf(analyses: ApiOfferDetail["analyses"] = []): Note[] {
	return analyses
		.filter(({ author }) => author === "agent")
		.map(({ createdAt, redFlags = [], ...note }) => ({
			...note,
			redFlags,
			writtenAt: createdAt,
		}))
		.sort((a, b) => b.writtenAt.localeCompare(a.writtenAt));
}

function pricesOf(
	versions: { fetchedAt: string; price: { amount: number } }[],
): Home["prices"] {
	return versions
		.map(({ fetchedAt, price }) => ({
			amount: price.amount,
			since: fetchedAt,
		}))
		.filter(({ amount }, i, all) => amount !== all[i - 1]?.amount);
}

function photosOf(images: string[], alt: string): Photo[] {
	if (images.length === 0)
		return [
			{
				alt: "No photos listed. Drawing of a building",
				placeholder: true,
				drawing: PLACEHOLDER_DRAWING,
			},
		];
	return images.map((src) => ({
		src,
		alt,
		drawing: PLACEHOLDER_DRAWING,
	}));
}
