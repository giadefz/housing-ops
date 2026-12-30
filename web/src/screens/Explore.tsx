import { useEffect, useRef } from "preact/hooks";
import type { Choice, Deck, DeckCard, Me } from "../model/types";
import { Avatar } from "../ui/Avatar";
import { HomeCard, type Action } from "../ui/HomeCard";
import {
	BoltIcon,
	CrossIcon,
	HeartIcon,
	RewindIcon,
	StarIcon,
} from "../ui/Icons";
import { Logo } from "../ui/Logo";
import { useSwipe } from "../ui/useSwipe";

export interface Leaving {
	card: DeckCard;
	action: Action;
	key: string;
}

interface Props {
	me: Me;
	deck: Deck;
	leaving: Leaving[];
	/** The card an undo has just brought back, and the vote it left with. */
	returned: { id: string; action: Action } | null;
	/** True while a sheet or the match screen is on top. */
	blocked: boolean;
	matchCount: number;
	onVote: (action: Action) => void;
	/** A button or a key: the same as `onVote`, guarded against double presses. */
	onPress: (action: Action, at: number) => void;
	onUndo: (at: number) => void;
	onDetails: (card: DeckCard) => void;
	onGone: (key: string) => void;
	onDragging: (dragging: boolean) => void;
	onMatches: () => void;
}

const KEYS: Record<string, Action> = {
	ArrowLeft: "pass",
	ArrowRight: "like",
	ArrowUp: "favourite",
	b: "boost",
	B: "boost",
};

export function Explore(props: Props) {
	const { me, deck, leaving, returned, blocked } = props;
	const stack = useRef<HTMLDivElement>(null);
	const partner = me.partner?.name ?? "";
	const [top, next] = deck.cards;
	const latest = useRef(props);
	latest.current = props;

	// When the deck runs out the focus goes where the next step is.
	const onward = useRef<HTMLButtonElement>(null);
	const over = !top;
	useEffect(() => {
		if (over && !blocked)
			requestAnimationFrame(() => onward.current?.focus());
	}, [over, blocked]);

	useSwipe(stack, {
		onSwipe: (choice: Choice) => props.onVote(choice),
		onDragging: props.onDragging,
	});

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			const now = latest.current;
			if (now.blocked || event.ctrlKey || event.metaKey || event.altKey)
				return;
			const action = KEYS[event.key];
			const undo = event.key === "z" || event.key === "Z";
			const enter =
				event.key === "Enter" &&
				!(event.target as Element).closest("button, a");
			if (!action && !undo && !enter) return;
			event.preventDefault();
			if (event.repeat) return;
			if (action) now.onPress(action, event.timeStamp);
			else if (undo) now.onUndo(event.timeStamp);
			else if (now.deck.cards[0]) now.onDetails(now.deck.cards[0]);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	// The card under, the card on top, and the ones still flying away.
	const layers = [
		...(next ? [{ card: next, role: "under" as const }] : []),
		...(top ? [{ card: top, role: "top" as const }] : []),
		...leaving.map((l) => ({
			card: l.card,
			role: "leaving" as const,
			action: l.action,
			gone: l.key,
		})),
	];

	const none = !top || blocked;

	return (
		<main class="explore">
			{me.partner && (
				<div class="paired">
					<p>
						<span class="faces">
							<Avatar name={me.name} size={24} mine />
							<Avatar name={partner} size={24} />
						</span>
						Paired with {partner} ❤️
					</p>
				</div>
			)}
			<div class="stack" ref={stack}>
				{!top && (
					<div class="done">
						<Logo size={88} />
						<h2>You've seen every home</h2>
						<p>
							{props.matchCount === 0
								? "No home in common yet."
								: props.matchCount === 1
									? `You and ${partner} have 1 home in common.`
									: `You and ${partner} have ${props.matchCount} homes in common.`}
						</p>
						<button
							ref={onward}
							type="button"
							class="primary"
							onClick={props.onMatches}
						>
							See matches
						</button>
					</div>
				)}
				{layers.map((layer) => (
					<HomeCard
						key={layer.card.home.id}
						card={layer.card}
						role={layer.role}
						partnerName={partner}
						action={
							"action" in layer
								? layer.action
								: returned?.id === layer.card.home.id
									? returned.action
									: undefined
						}
						returning={returned?.id === layer.card.home.id}
						onDetails={() => props.onDetails(layer.card)}
						onGone={() =>
							"gone" in layer && props.onGone(layer.gone)
						}
					/>
				))}
			</div>
			<div class="actions" role="group" aria-label="Vote">
				<button
					type="button"
					class="round small rewind"
					aria-label="Undo the last vote"
					aria-keyshortcuts="Z"
					disabled={!deck.canUndo || blocked}
					onClick={(e) => props.onUndo(e.timeStamp)}
				>
					<RewindIcon size={24} />
				</button>
				<button
					type="button"
					class="round pass"
					aria-keyshortcuts="ArrowLeft"
					disabled={none}
					onClick={(e) => props.onPress("pass", e.timeStamp)}
				>
					<span class="disc">
						<CrossIcon size={28} />
					</span>
					<span class="label">Pass</span>
				</button>
				<button
					type="button"
					class="round star"
					aria-keyshortcuts="ArrowUp"
					disabled={none}
					onClick={(e) => props.onPress("favourite", e.timeStamp)}
				>
					<span class="disc">
						<StarIcon size={30} />
					</span>
					<span class="label">Favourite</span>
				</button>
				<button
					type="button"
					class="round heart"
					aria-keyshortcuts="ArrowRight"
					disabled={none}
					onClick={(e) => props.onPress("like", e.timeStamp)}
				>
					<span class="disc">
						<HeartIcon size={32} />
					</span>
					<span class="label">Like</span>
				</button>
				<button
					type="button"
					class="round small boost"
					aria-label={`Boost: like and send to ${partner}`}
					aria-keyshortcuts="B"
					disabled={none}
					onClick={(e) => props.onPress("boost", e.timeStamp)}
				>
					<BoltIcon size={26} />
				</button>
			</div>
		</main>
	);
}
