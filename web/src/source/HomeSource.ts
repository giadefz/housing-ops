import type {
	Choice,
	Deck,
	DeckCard,
	Digest,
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
	home(id: string): Promise<DeckCard | null>;
	vote(homeId: string, choice: Choice): Promise<void>;
	requestViewing(homeId: string): Promise<void>;
	digest(): Promise<Digest>;
	createProfile(input: ProfileDraft): Promise<void>;
	/** Called when something changes that this app did not do itself. */
	subscribe(listener: () => void): () => void;
}
