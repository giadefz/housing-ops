import { useEffect, useState } from "preact/hooks";
import type { DeckCard, Digest } from "../model/types";
import type { HomeSource } from "../source/HomeSource";

/** The homes I like, read again each time their page is `open`. Undefined while they arrive. */
export function useLiked(
	source: HomeSource,
	open: boolean,
	digest?: Digest,
): DeckCard[] | undefined {
	const [liked, setLiked] = useState<DeckCard[]>();

	useEffect(() => {
		if (!open || !digest) return;
		let current = true;
		const show = (cards: DeckCard[]) => {
			if (current) setLiked(cards);
		};
		setLiked(undefined);
		void source.liked().then(show, () => show([]));
		return () => {
			current = false;
		};
	}, [source, open, digest]);

	return liked;
}
