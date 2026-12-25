import type {
	Choice,
	Deck,
	DeckCard,
	Match,
	Me,
	Message,
	Stats,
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
	/** Homes in common: my favourites first, then the newest match first. */
	matches(): Promise<Match[]>;
	/** Homes in common, and those no longer so that have messages. Latest activity first. */
	conversations(): Promise<Match[]>;
	/** Records that the match screen has been shown. */
	acknowledge(matchId: string, key: string): Promise<void>;
	messages(matchId: string): Promise<Message[]>;
	/** Rejects blank or over-long text, and a home that is no longer in common. */
	send(matchId: string, text: string, key: string): Promise<Message>;
	/** Records that the conversation has been opened and read up to now. */
	read(matchId: string, key: string): Promise<void>;
	/** Asks for a viewing with a ready-made message, once for each match. */
	requestViewing(matchId: string, key: string): Promise<void>;
	rename(name: string, key: string): Promise<void>;
	stats(): Promise<Stats>;
	/** Called when something changes that this app did not do itself. */
	subscribe(listener: () => void): () => void;
}
