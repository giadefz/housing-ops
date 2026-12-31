import { useEffect, useRef, useState } from "preact/hooks";
import { clear } from "../fx/burst";
import { cheer, play, readySounds } from "../fx/play";
import type { Choice, Deck, DeckCard, ScanResult } from "../model/types";
import { Thumbs } from "../ui/Gallery";
import { HomeCard, type Action } from "../ui/HomeCard";
import { HomeDetails } from "../ui/HomeDetails";
import { CrossIcon, HeartIcon, RewindIcon, StarIcon } from "../ui/Icons";
import { Logo } from "../ui/Logo";
import { useScan } from "../ui/useScan";
import { useSwipe } from "../ui/useSwipe";

export interface Leaving {
	card: DeckCard;
	action: Action;
	key: string;
}

interface Props {
	deck: Deck;
	leaving: Leaving[];
	/** The card an undo has just brought back, and the vote it left with. */
	returned: { card: DeckCard; action: Action } | null;
	canUndo: boolean;
	/** True while a sheet is on top. */
	blocked: boolean;
	onVote: (action: Action) => void;
	/** A button or a key: the same as `onVote`, guarded against double presses. */
	onPress: (action: Action, at: number) => void;
	onUndo: (at: number) => void;
	/** The photo on show of a home. */
	photoAt: (id: string) => number;
	onPhoto: (id: string, at: number) => void;
	/** `from` is the card it opens out of. */
	onOpen: (card: DeckCard, from?: HTMLElement) => void;
	/** There is room for everything about the home beside its photo. */
	wide: boolean;
	onRequestViewing: (card: DeckCard) => Promise<void>;
	onGone: (key: string) => void;
	onDragging: (dragging: boolean) => void;
	onRefresh: () => void;
	onScan: () => Promise<ScanResult>;
}

const KEYS: Record<string, Action> = {
	ArrowLeft: "pass",
	ArrowRight: "like",
	ArrowUp: "favourite",
};

export function Explore(props: Props) {
	const { deck, leaving, returned, blocked } = props;
	const { scanning, scanMessage, runScan } = useScan(props.onScan);
	/** The button that has just voted, for as long as it pops. */
	const [popped, setPopped] = useState<Action | null>(null);
	const lastLeft = leaving.at(-1);
	useEffect(() => setPopped(lastLeft?.action ?? null), [lastLeft?.key]);
	useEffect(readySounds, []);
	useEffect(() => clear, []);
	const stack = useRef<HTMLDivElement>(null);
	const [top, next] = deck.cards;
	const latest = useRef(props);
	latest.current = props;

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
		onSwipe: (choice: Choice) => props.onVote(choice),
		onUp: (element) => {
			// With room to spare the details are already beside the photo.
			if (top && !props.wide) props.onOpen(top, element);
		},
		onDragging: props.onDragging,
		onNear: () => play("near"),
	});

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			const now = latest.current;
			if (now.blocked || event.ctrlKey || event.metaKey || event.altKey)
				return;
			const action = KEYS[event.key];
			const enter =
				event.key === "Enter" &&
				!(event.target as Element).closest("button, a");
			const undo = event.key === "z" || event.key === "Z";
			if (!action && !undo && !enter) return;
			event.preventDefault();
			if (event.repeat) return;
			if (action) now.onPress(action, event.timeStamp);
			else if (undo) now.onUndo(event.timeStamp);
			else if (now.deck.cards[0]) now.onOpen(now.deck.cards[0]);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	// The card under, the card on top, and the ones still flying away.
	const layers = [
		...(next ? [{ card: next, role: "under" as const }] : []),
		...(top
			? [
					{
						card: top,
						role: "top" as const,
						action:
							returned?.card.home.id === top.home.id
								? returned.action
								: undefined,
					},
				]
			: []),
		...leaving.map((l) => ({
			card: l.card,
			role: "leaving" as const,
			action: l.action,
			gone: l.key,
		})),
	];

	const none = !top || blocked;

	return (
		<main
			class={popped ? `explore voted-${popped}` : "explore"}
			onAnimationEnd={(e) => e.animationName === "pop" && setPopped(null)}
		>
			<div class="stack" ref={stack}>
				{!top && (
					<div class="done">
						<Logo size={88} />
						<h2>No homes to vote on</h2>
						<p>
							New listings that pass your profile will appear
							here.
						</p>
						<button
							ref={onward}
							type="button"
							class="primary"
							disabled={scanning}
							onClick={() => void runScan()}
						>
							{scanning ? "Scanning…" : "Scan for new homes"}
						</button>
						<button
							type="button"
							class="secondary"
							onClick={props.onRefresh}
						>
							Check for more
						</button>
						{scanMessage && (
							<p class="about" role="status">
								{scanMessage}
							</p>
						)}
					</div>
				)}
				{layers.map((layer) => (
					<HomeCard
						key={layer.card.home.id}
						card={layer.card}
						role={layer.role}
						action={"action" in layer ? layer.action : undefined}
						at={props.photoAt(layer.card.home.id)}
						onAt={(at) => props.onPhoto(layer.card.home.id, at)}
						onOpen={(from) => props.onOpen(layer.card, from)}
						onGone={() =>
							"gone" in layer && props.onGone(layer.gone)
						}
					/>
				))}
			</div>
			{props.wide && top && (
				<>
					<Thumbs
						key={`photos-${top.home.id}`}
						photos={top.home.photos}
						at={props.photoAt(top.home.id)}
						onAt={(at) => props.onPhoto(top.home.id, at)}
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
			<div class="actions" role="group" aria-label="Vote">
				<button
					type="button"
					class="round small rewind"
					aria-label="Undo the last vote"
					aria-keyshortcuts="Z"
					disabled={!props.canUndo || blocked}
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
			</div>
		</main>
	);
}
