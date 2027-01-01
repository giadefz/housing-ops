import { useEffect, useRef, useState } from "preact/hooks";
import { clear } from "../fx/burst";
import { cheer, play, readySounds } from "../fx/play";
import type { Choice, Deck, DeckCard, ScanResult } from "../model/types";
import type { Votes } from "../state/useVotes";
import { expand } from "../ui/expand";
import { Thumbs } from "../ui/Gallery";
import { HomeCard, type CardRole } from "../ui/HomeCard";
import { HomeDetails } from "../ui/HomeDetails";
import { useKeys } from "../ui/useKeys";
import { useScan } from "../ui/useScan";
import { useSwipe } from "../ui/swipe/useSwipe";
import { EmptyDeck } from "./EmptyDeck";
import { VoteButtons } from "./VoteButtons";

interface Props {
	deck: Deck;
	votes: Votes;
	/** True while a sheet is on top. */
	blocked: boolean;
	/** The photo on show of a home. */
	photoAt: (id: string) => number;
	onPhoto: (id: string, at: number) => void;
	/** The photo on show takes the whole screen. */
	onZoom: () => void;
	/** There is room for everything about the home beside its photo. */
	wide: boolean;
	onRequestViewing: (card: DeckCard) => Promise<void>;
	onDragging: (dragging: boolean) => void;
	onRefresh: () => void;
	onScan: () => Promise<ScanResult>;
}

const KEYS: Record<string, Choice> = {
	ArrowLeft: "pass",
	ArrowRight: "like",
	ArrowUp: "favourite",
};

interface Layer {
	card: DeckCard;
	role: CardRole;
	action?: Choice;
	/** The flight to end when the card is out of sight. */
	flight?: string;
}

/** The card under, the card on top, and the ones still flying away. */
function layersOf(deck: Deck, { returned, leaving }: Votes): Layer[] {
	const [top, next] = deck.cards;
	const layers: Layer[] = [];
	if (next) layers.push({ card: next, role: "under" });
	if (top) {
		const back = returned?.card.home.id === top.home.id;
		layers.push({
			card: top,
			role: "top",
			action: back ? returned?.action : undefined,
		});
	}
	for (const { card, action, key } of leaving)
		layers.push({ card, role: "leaving", action, flight: key });
	return layers;
}

export function Explore(props: Props) {
	const { deck, votes, blocked, wide, photoAt, onPhoto, onZoom } = props;
	const scan = useScan(props.onScan);
	/** The button that has just voted, for as long as it pops. */
	const [popped, setPopped] = useState<Choice | null>(null);
	const lastLeft = votes.leaving.at(-1);
	useEffect(() => setPopped(lastLeft?.action ?? null), [lastLeft?.key]);
	useEffect(readySounds, []);
	useEffect(() => clear, []);
	const stack = useRef<HTMLDivElement>(null);
	const top = deck.cards[0];

	// When the deck runs out the focus goes where the next step is.
	const onward = useRef<HTMLButtonElement>(null);
	const over = !top;
	// The last home has just gone: only when it goes under the member's eyes.
	const had = useRef(false);
	useEffect(() => {
		if (had.current && over) cheer("done", stack.current, { count: 40 });
		had.current = !over;
	}, [over]);
	useEffect(() => {
		if (over && !blocked)
			requestAnimationFrame(() => onward.current?.focus());
	}, [over, blocked]);

	useSwipe(stack, {
		onSwipe: (choice) => void votes.vote(choice),
		onDragging: props.onDragging,
		onNear: () => play("near"),
	});

	useKeys((event) => {
		if (blocked || event.ctrlKey || event.metaKey || event.altKey) return;
		const action = KEYS[event.key];
		const enter =
			event.key === "Enter" &&
			!(event.target as Element).closest("button, a");
		const undo = event.key === "z" || event.key === "Z";
		if (!action && !undo && !enter) return;
		event.preventDefault();
		if (event.repeat) return;
		if (action) votes.pressVote(action, event.timeStamp);
		else if (undo) votes.pressUndo(event.timeStamp);
		else if (wide && top) onZoom();
		else expand(stack.current?.querySelector(".card.top"));
	});

	return (
		<main
			class={popped ? `explore voted-${popped}` : "explore"}
			onAnimationEnd={(e) => e.animationName === "pop" && setPopped(null)}
		>
			<div class="stack" ref={stack}>
				{!top && (
					<EmptyDeck
						scan={scan}
						button={onward}
						onRefresh={props.onRefresh}
					/>
				)}
				{layersOf(deck, votes).map(({ card, role, action, flight }) => (
					<HomeCard
						key={card.home.id}
						card={card}
						role={role}
						action={action}
						at={photoAt(card.home.id)}
						onAt={(at) => onPhoto(card.home.id, at)}
						onZoom={onZoom}
						wide={wide}
						onRequestViewing={() => props.onRequestViewing(card)}
						onGone={() => flight && votes.gone(flight)}
					/>
				))}
			</div>
			{wide && top && (
				<>
					<Thumbs
						key={`photos-${top.home.id}`}
						photos={top.home.photos}
						at={photoAt(top.home.id)}
						onAt={(at) => onPhoto(top.home.id, at)}
					/>
					<aside aria-label="About this home">
						<HomeDetails
							key={top.home.id}
							card={top}
							onRequestViewing={() => props.onRequestViewing(top)}
						/>
					</aside>
				</>
			)}
			<VoteButtons votes={votes} empty={over} blocked={blocked} />
		</main>
	);
}
