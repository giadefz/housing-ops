import type { RefObject } from "preact";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { Deck, DeckCard, Digest } from "../model/types";
import { ProfileMissingError, type HomeSource } from "../source/HomeSource";

export interface Feed {
	deck?: Deck;
	digest?: Digest;
	error?: string;
	needsProfile: boolean;
	setDigest: (change: (now?: Digest) => Digest | undefined) => void;
	profileMade: () => void;
	/** Reads deck and digest again. The card on top stays there. */
	refresh: () => Promise<void>;
	show: (next: Deck) => void;
	/** The card on top stays there, as it is now, even if the server has no more to ask about it. */
	keep: (card: DeckCard) => void;
	/** The deck on the screen, for whoever cannot wait for the next drawing. */
	shown: RefObject<Deck | undefined>;
	/** Homes with a vote on its way: a stale deck must not bring them back. */
	inFlight: RefObject<Set<string>>;
	/** A card an undo brought back, or `keep` holds: it stays on top until it is voted. */
	undone: RefObject<DeckCard | undefined>;
}

/** The homes to vote on and the profile, kept fresh. */
export function useFeed(source: HomeSource): Feed {
	const [deck, setDeck] = useState<Deck>();
	const [digest, setDigest] = useState<Digest>();
	const [error, setError] = useState<string>();
	const [needsProfile, setNeedsProfile] = useState(false);

	const shown = useRef<Deck>(undefined);
	/** The card that must stay on top whatever arrives. */
	const pinned = useRef<string>(undefined);
	const inFlight = useRef(new Set<string>());
	const undone = useRef<DeckCard>(undefined);
	const latestRefresh = useRef(0);

	const show = useCallback((next: Deck) => {
		shown.current = next;
		pinned.current = next.cards[0]?.home.id;
		setDeck(next);
	}, []);

	/** What arrived, without the homes being voted and with the same card on top. */
	const settled = useCallback((next: Deck): Deck => {
		const cards = next.cards.filter(
			(card) => !inFlight.current.has(card.home.id),
		);
		const held = cards.findIndex((card) => card.home.id === pinned.current);
		if (held > 0) cards.unshift(...cards.splice(held, 1));
		else if (held < 0 && undone.current) cards.unshift(undone.current);
		return { ...next, cards };
	}, []);

	const keep = useCallback((card: DeckCard) => {
		if (shown.current?.cards[0]?.home.id === card.home.id)
			undone.current = card;
	}, []);

	const refresh = useCallback(async () => {
		const turn = ++latestRefresh.current;
		try {
			const [next, who] = await Promise.all([
				source.deck(),
				source.digest(),
			]);
			if (turn !== latestRefresh.current) return;
			show(settled(next));
			setDigest(who);
			setNeedsProfile(false);
			setError(undefined);
		} catch (reason) {
			if (reason instanceof ProfileMissingError) {
				setNeedsProfile(true);
				setError(undefined);
				return;
			}
			if (turn !== latestRefresh.current) return;
			setError(
				reason instanceof Error
					? reason.message
					: "Could not load homes",
			);
		}
	}, [source, show, settled]);

	useEffect(() => {
		void refresh();
		return source.subscribe(() => void refresh());
	}, [source, refresh]);

	const profileMade = useCallback(() => setNeedsProfile(false), []);

	return {
		deck,
		digest,
		error,
		needsProfile,
		setDigest,
		profileMade,
		refresh,
		show,
		keep,
		shown,
		inFlight,
		undone,
	};
}
