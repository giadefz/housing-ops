import type {
	Choice,
	Deck,
	DeckCard,
	Match,
	Me,
	Message,
	Undone,
} from "../model/types";

/**
 * Everything the screens know about the world. Every write carries a key made when the
 * gesture happened: the same key arriving twice has no second effect.
 */
export interface HomeSource {
	me(): Promise<Me>;
	/** Homes I have not voted on yet, in the order to show them. */
	deck(): Promise<Deck>;
	home(id: string): Promise<DeckCard | null>;
	vote(homeId: string, choice: Choice, key: string): Promise<void>;
	/** A like that also sends the home to the partner. */
	boost(homeId: string, key: string): Promise<void>;
	/** Removes my latest vote. Resolves to null when there is nothing to remove. */
	undo(key: string): Promise<Undone | null>;
	/** My favourites first, then the newest match first. */
	matches(): Promise<Match[]>;
	/** Records that the match screen has been shown. */
	acknowledge(matchId: string, key: string): Promise<void>;
	messages(matchId: string): Promise<Message[]>;
	send(matchId: string, text: string, key: string): Promise<Message>;
	/** Called when something changes that this app did not do itself. */
	subscribe(listener: () => void): () => void;
}
