/** What one person says about one home. */
export type Choice = "pass" | "like" | "favourite";

export type Market = "rent" | "buy";

export type Layout =
	| "apartment"
	| "penthouse"
	| "studio"
	| "duplex"
	| "terrace"
	| "house"
	| "other";

export interface Price {
	amount: number;
	currency: string;
	period: "month" | "once";
}

/** One picture of a home: the real photo when there is one, and a drawing that stands in for it. */
export interface Photo {
	src?: string;
	alt: string;
	/** True when the listing has no photo at all. */
	placeholder?: boolean;
	/** Data URI of the stand-in drawing. */
	readonly drawing: string;
}

/** A place on the map. */
export interface Position {
	lat: number;
	lng: number;
}

/** The place of the member that every home is measured from. */
export interface Place extends Position {
	name?: string;
}

export interface AreaPrice {
	area: string;
	perM2: number;
	/** The median of the area. */
	areaPerM2: number;
	/** How many homes it comes from. */
	homes: number;
	level: "low" | "usual" | "high";
}

/** A listing as the app shows it. Unknown facts are absent, never zero. */
export interface Home {
	id: string;
	title?: string;
	market: Market;
	price: Price;
	url: string;
	description: string;
	postedAt?: string;
	locality: string;
	area?: string;
	layout: Layout;
	sizeM2?: number;
	/** Its price per m² against the homes of its area, when there are enough of them. */
	areaPrice?: AreaPrice;
	rooms?: number;
	bathrooms?: number;
	floor?: number;
	energyClass?: string;
	/** As "D08 XY12". More than one when only the description has them. */
	eircodes?: string[];
	/** The kind of home in the listing's own words: "Semi-D", "End of Terrace". */
	kind?: string;
	yearBuilt?: number;
	floorsTotal?: number;
	position?: Position;
	provider?: string;
	listingId?: string;
	/** When this instance first read the listing, and when it last did. */
	firstSeen?: string;
	lastSeen?: string;
	/** Every price it has had, oldest first, without repetitions. */
	prices?: { amount: number; since: string }[];
	photos: Photo[];
}

/** How a home did against one rule of the member's profile. */
export interface Check {
	rule: string;
	outcome: "pass" | "reject" | "skip";
	reason: string;
}

/** What an agent wrote about a home for this member. */
export interface Note {
	id: string;
	verdict: string;
	reason: string;
	pros: string[];
	cons: string[];
	redFlags: string[];
	priceAssessment?: string;
	recommendation?: string;
	writtenAt: string;
}

export interface DeckCard {
	home: Home;
	viewingRequested?: boolean;
	/** True when an agent has already judged it: the member's answer leaves that judgment alone. */
	judged?: boolean;
	checks?: Check[];
	/** Newest first. */
	notes?: Note[];
}

/** A home I like, with the others who like it too. */
export interface Match {
	card: DeckCard;
	likedBy: { name: string; viewingRequested: boolean }[];
	/** True once the listing has left the market. */
	closed: boolean;
}

export interface Deck {
	cards: DeckCard[];
}

export interface Budget {
	max: number;
	currency: string;
	min?: number;
}

export interface ProfileSummary {
	market: Market;
	country: string;
	budget: Budget;
	areas: string[];
	layouts?: Layout[];
	bedrooms?: { min?: number; max?: number };
	minSizeM2?: number;
	dealBreakers?: string[];
	notes?: string;
	place?: Place | null;
	gate: boolean;
	recheckHours: number;
	feed?: { target: number; batch: number };
	minBathrooms?: number;
	maxDistanceKm?: number;
	office?: { label: string; lat: number; lng: number };
	excludeAreas?: string[];
	minSizeCenterM2?: number;
	cityCenterKm?: number;
}

export interface ProfileDraft {
	market: Market;
	country: string;
	budget: { max: number; currency: string };
	areas: string[];
	gate: boolean;
}

export interface FeatureCount {
	value: string;
	count: number;
}

export interface OfferSummary {
	id: string;
	provider: string;
	price: { amount: number; currency: string };
	addressShort: string;
	bedrooms?: number;
	sizeM2?: number;
	layout: string;
	marketStatus?: string;
	userStatus: string;
	fetchedAt: string;
}

export interface PriceStats {
	min: number;
	median: number;
	max: number;
}

export interface DigestStats {
	favorited: { count: number; offers: OfferSummary[] };
	starred: OfferSummary[];
	rejected: { count: number; reasons: FeatureCount[] };
	priceBands: {
		favorited: PriceStats | null;
		overall: PriceStats | null;
	};
	topFeatures: {
		layouts: FeatureCount[];
		bedrooms: FeatureCount[];
		ber: FeatureCount[];
	};
	seen: { viewed: number; total: number };
}

export interface Digest {
	profile: ProfileSummary;
	stats: DigestStats;
	generatedAt: string;
}

export interface ScanResult {
	fetched: number;
	stored: number;
	deadLettered: number;
}
