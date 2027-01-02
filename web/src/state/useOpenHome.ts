import { useCallback, useState } from "preact/hooks";
import type { DeckCard } from "../model/types";

export interface OpenHome {
	/** The home whose details are open. */
	sheet: DeckCard | null;
	open: (card: DeckCard) => void;
	close: () => void;
	/** Marks the open home as one I asked to visit. */
	viewingAsked: (card: DeckCard) => void;
	/** The open home as it is now, if it is still that one. */
	update: (card: DeckCard) => void;
	/** The photo on show takes the whole screen. */
	zoomed: boolean;
	setZoomed: (zoomed: boolean) => void;
	/** The photo on show of a home. */
	photoAt: (id: string) => number;
	showPhoto: (id: string, at: number) => void;
}

/** Which home is open, and which of its photos. */
export function useOpenHome(): OpenHome {
	const [sheet, setSheet] = useState<DeckCard | null>(null);
	const [zoomed, setZoomed] = useState(false);
	/** The last photo turned to, and of which home: every other home shows its first one. */
	const [photo, setPhoto] = useState({ id: "", at: 0 });

	const close = useCallback(() => {
		setSheet(null);
		setZoomed(false);
	}, []);
	const viewingAsked = useCallback((card: DeckCard) => {
		setSheet((open) => open && { ...card, viewingRequested: true });
	}, []);

	const update = useCallback((card: DeckCard) => {
		setSheet((open) => (open?.home.id === card.home.id ? card : open));
	}, []);

	return {
		sheet,
		open: setSheet,
		close,
		viewingAsked,
		update,
		zoomed,
		setZoomed,
		photoAt: (id) => (photo.id === id ? photo.at : 0),
		showPhoto: (id, at) => setPhoto({ id, at }),
	};
}
