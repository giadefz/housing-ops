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
	rooms?: number;
	bathrooms?: number;
	floor?: number;
	energyClass?: string;
	photos: Photo[];
}

export interface DeckCard {
	home: Home;
	viewingRequested?: boolean;
	/** True when an agent has already judged it: the member's answer leaves that judgment alone. */
	judged?: boolean;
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
	gate: boolean;
	recheckHours: number;
	feed?: { target: number; batch: number };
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
