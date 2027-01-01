import { useCallback, useRef, useState } from "preact/hooks";
import { cheer, play } from "../fx/play";
import { placeLabel, priceLabel, titleOf } from "../model/format";
import type { Choice, DeckCard, Home } from "../model/types";
import type { HomeSource } from "../source/HomeSource";
import type { Feed } from "./useFeed";
import type { Notices } from "./useNotices";

/** A second press this soon is a double tap, not a second vote. */
const PRESS_GAP = 350;
/** A card has flown away by now, even if its animation never said so. */
const FLIGHT_MS = 800;

const SAID: Record<Choice, string> = {
	pass: "Passed",
	like: "Liked",
	favourite: "Marked as favourite",
};

export interface Voted {
	card: DeckCard;
	action: Choice;
}

/** A card flying away with its vote. */
export interface Leaving extends Voted {
	key: string;
}

export interface Votes {
	leaving: Leaving[];
	/** The card an undo has just brought back, and the vote it left with. */
	returned: Voted | null;
	canUndo: boolean;
	vote: (action: Choice) => Promise<void>;
	/** A button or a key: the same as `vote`, guarded against double presses. */
	pressVote: (action: Choice, at: number) => void;
	pressUndo: (at: number) => void;
	/** That card has finished flying. */
	gone: (key: string) => void;
}

const newKey = () =>
	`${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

function celebrateVote(action: Choice): void {
	if (action === "like")
		cheer("yes", document.querySelector(".heart .disc"), {
			count: 10,
			up: 560,
			wide: 130,
			shapes: ["heart"],
		});
	else play(action === "pass" ? "no" : "save");
}

function voteNotice(action: Choice, home: Home, next?: Home): string {
	const now = next
		? `Now showing ${titleOf(next)}, ${priceLabel(next.price)}, ${placeLabel(next)}.`
		: "No more homes to see.";
	return `${SAID[action]}: ${titleOf(home)}. ${now}`;
}

/** Runs an action unless another one has just run. */
function usePressGuard() {
	const quietUntil = useRef(0);
	// Timed by when the press happened, not by when a busy phone got round to it.
	return useCallback((at: number, action: () => void) => {
		if (at < quietUntil.current) return;
		quietUntil.current = at + PRESS_GAP;
		action();
	}, []);
}

/** Votes on the top card, at once on the screen and then on the server, and takes the last one back. */
export function useVotes(
	source: HomeSource,
	{ refresh, show, shown, inFlight, undone }: Feed,
	{ say, warn }: Notices,
	still: boolean,
): Votes {
	const [leaving, setLeaving] = useState<Leaving[]>([]);
	const [lastVote, setLastVote] = useState<Voted | null>(null);
	const [returned, setReturned] = useState<Voted | null>(null);
	const guarded = usePressGuard();

	const gone = useCallback((key: string) => {
		setLeaving((all) => all.filter((entry) => entry.key !== key));
	}, []);

	/** Brings a card back on top, from the side it left by. */
	const putBack = useCallback(
		(from: Voted) => {
			const { card } = from;
			const other = (entry: DeckCard) => entry.home.id !== card.home.id;
			undone.current = card;
			setReturned(from);
			setLeaving((all) => all.filter((entry) => other(entry.card)));
			show({ cards: [card, ...shown.current!.cards.filter(other)] });
		},
		[show],
	);

	const flyAway = useCallback(
		(voted: Voted) => {
			if (still) return;
			const key = newKey();
			setLeaving((all) => [...all, { ...voted, key }]);
			setTimeout(() => gone(key), FLIGHT_MS);
		},
		[still, gone],
	);

	const vote = useCallback(
		async (action: Choice) => {
			const current = shown.current;
			const top = current?.cards[0];
			if (!current || !top) return;
			const { id } = top.home;
			const voted = { card: top, action };
			inFlight.current.add(id);
			undone.current = undefined;
			setReturned(null);
			setLastVote(voted);
			celebrateVote(action);
			show({ ...current, cards: current.cards.slice(1) });
			flyAway(voted);
			say(voteNotice(action, top.home, current.cards[1]?.home));
			try {
				await source.vote(top, action);
			} catch {
				setLastVote(null);
				putBack(voted);
				warn("That vote was not saved. Please try again.");
			} finally {
				inFlight.current.delete(id);
				await refresh();
			}
		},
		[source, refresh, show, flyAway, say, warn, putBack],
	);

	const undo = useCallback(async () => {
		if (!lastVote || !shown.current) return;
		const { card } = lastVote;
		play("back");
		setLastVote(null);
		putBack(lastVote);
		say(`Vote removed. Back to ${titleOf(card.home)}.`);
		try {
			await source.undo(card);
		} catch {
			undone.current = undefined;
			setLastVote((later) => later ?? lastVote);
			warn("That vote was not removed. Please try again.");
			await refresh();
		}
	}, [lastVote, source, refresh, say, warn, putBack]);

	return {
		leaving,
		returned,
		canUndo: lastVote !== null,
		vote,
		pressVote: (action, at) => guarded(at, () => void vote(action)),
		pressUndo: (at) => guarded(at, () => void undo()),
		gone,
	};
}
