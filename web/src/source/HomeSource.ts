import type {
	Choice,
	Deck,
	DeckCard,
	Digest,
	Match,
	Place,
	ProfileDraft,
	ScanResult,
} from "../model/types";
import type { UiExtension } from "../model/uiExtension";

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
	/** Homes I marked as liked/favourited. */
	liked(): Promise<DeckCard[]>;
	digest(): Promise<Digest>;
	createProfile(input: ProfileDraft): Promise<void>;
	/** Where every home is measured from; null takes it away. */
	setPlace(place: Place | null): Promise<void>;
	/** Fetches new listings from the configured providers. */
	scan(): Promise<ScanResult>;
	/** The buttons the instance adds to the app. None when the server has no answer. */
	uiExtensions(): Promise<UiExtension[]>;
	/** Does what one of those buttons stands for, on a home. */
	runUiAction(offerId: string, extension: UiExtension): Promise<void>;
	/** Called when something changes that this app did not do itself. */
	subscribe(listener: () => void): () => void;
}
