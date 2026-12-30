/** What one person says about one home. A boost is a "like" that is also sent to the partner. */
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
	terraceM2?: number;
	hasGarden?: boolean;
	energyClass?: string;
	photos: Photo[];
}

/** The only things the app ever learns about the partner's vote before a match. A "no" is never told. */
export type PartnerSignal = "sent" | "favourite" | "liked";

export interface DeckCard {
	home: Home;
	partner?: PartnerSignal;
}

export interface Deck {
	cards: DeckCard[];
	/** How many homes exist, voted or not. */
	total: number;
	canUndo: boolean;
}

export interface Match {
	id: string;
	home: Home;
	mineFavourite: boolean;
	theirFavourite: boolean;
	/** False until the match screen has been shown for this match. */
	announced: boolean;
	/** Percentage of agreement, or null while there are too few homes in common. */
	inTune: number | null;
	/** False once a yes has turned into a no: the conversation is then read only. */
	inCommon: boolean;
	/** Born with the match: it never changes and is never used again. */
	number: number;
	/** True once the conversation has been opened. */
	opened: boolean;
	viewingRequested: boolean;
	unread: number;
	last?: Message;
}

export interface Stats {
	seen: number;
	inCommon: number;
	inTune: number | null;
}

export interface Me {
	name: string;
	partner: { name: string } | null;
}

export interface Message {
	id: string;
	matchId: string;
	from: "me" | "partner";
	text: string;
	sentAt: number;
}

/** The vote that an undo has just removed. */
export interface Undone {
	homeId: string;
	choice: Choice;
	boosted: boolean;
}
