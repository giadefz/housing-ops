import type {
	Choice,
	Deck,
	DeckCard,
	Digest,
	Match,
	Place,
	ProfileDraft,
} from "../model/types";

/** Thrown when the signed-in member has no profile yet. */
export class ProfileMissingError extends Error {
	constructor() {
		super("profile missing");
		this.name = "ProfileMissingError";
	}
}

/** Everything the screens know about the world. */
export interface HomeSource {
	/** Homes waiting for a vote, in display order. */
	deck(): Promise<Deck>;
	home(id: string): Promise<DeckCard>;
	vote(card: DeckCard, choice: Choice): Promise<void>;
	/** Takes a vote back: the home waits for an answer again. */
	undo(card: DeckCard): Promise<void>;
	requestViewing(card: DeckCard): Promise<void>;
	/** Homes somebody else likes too, newest match first. */
	matches(): Promise<Match[]>;
	digest(): Promise<Digest>;
	createProfile(input: ProfileDraft): Promise<void>;
	/** Where every home is measured from; null takes it away. */
	setPlace(place: Place | null): Promise<void>;
	/** Called when something changes that this app did not do itself. */
	subscribe(listener: () => void): () => void;
}
