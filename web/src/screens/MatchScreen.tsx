import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { burst, burstFrom, clear } from "../fx/burst";
import { play } from "../fx/play";
import { namesOf, placeLabel, priceLabel, titleOf } from "../model/format";
import type { Match, Photo } from "../model/types";
import { Avatar } from "../ui/Avatar";
import { Dialog } from "../ui/Dialog";
import { HeartIcon } from "../ui/Icons";
import { Picture } from "../ui/Picture";
import { useReducedMotion } from "../ui/useMedia";

/** When each thing happens, in milliseconds. The same times are in match.css. */
const OPENS = 620;
const CHEERS = 1050;
/** A double tap on the heart must not also dismiss the news it brought. */
const ARMED_AFTER = 700;

/**
 * Somebody knocks, the door opens and the home they both like is behind it. Every touch throws
 * hearts, and each one plays the next note of a tune.
 */
export function MatchScreen({
	match,
	others,
	onOpen,
	onClose,
}: {
	match: Match;
	/** How many more new matches wait in the list. */
	others: number;
	onOpen: () => void;
	onClose: () => void;
}) {
	const shownAt = useRef(performance.now());
	const armed = (action: () => void) => (event: MouseEvent) => {
		if (event.timeStamp - shownAt.current > ARMED_AFTER) action();
	};
	const door = useRef<HTMLDivElement>(null);
	const still = useReducedMotion();
	const { home } = match.card;
	const partner = namesOf(match.likedBy);

	useShow(door, still, home.id);

	/** The home behind the door moves a little with the finger, as behind a real one. */
	const lean = (event: PointerEvent) => {
		const box = door.current;
		if (!box || still) return;
		const { left, top, width, height } = box.getBoundingClientRect();
		const from = (at: number, start: number, size: number) =>
			String(Math.max(-1, Math.min(1, (at - start) / size - 0.5)));
		box.style.setProperty("--lean-x", from(event.clientX, left, width));
		box.style.setProperty("--lean-y", from(event.clientY, top, height));
	};

	return (
		<Dialog
			label={`It's a match: you both liked ${titleOf(home)}`}
			className="match"
			onClose={onClose}
		>
			<div
				class="match-stage"
				onPointerMove={lean}
				onPointerDown={(event) => {
					lean(event);
					play("heart");
					burst(event.clientX, event.clientY, {
						count: 9,
						up: 420,
						wide: 190,
						shapes: ["heart"],
					});
				}}
			>
				<h2>CASA MATCH!</h2>
				<Door door={door} photo={home.photos[0]!} />
				<Pair partner={partner} />
				<div class="match-words">
					<p class="both">You & {partner} both like this home</p>
					<h3>{titleOf(home)}</h3>
					<p>
						{placeLabel(home)} — {priceLabel(home.price)}
					</p>
					{others > 0 && <p>and {others} more in Matches</p>}
				</div>
			</div>
			<div class="match-actions">
				<button type="button" class="primary" onClick={armed(onOpen)}>
					See this home
				</button>
				<button
					type="button"
					class="secondary"
					onClick={armed(onClose)}
				>
					Keep browsing
				</button>
			</div>
		</Dialog>
	);
}

/** The knock, the door that opens and the cheers, each at its time. */
function useShow(
	door: RefObject<HTMLDivElement | null>,
	still: boolean,
	id: string,
): void {
	useEffect(() => clear, []);
	useEffect(() => {
		if (still) {
			play("match");
			return;
		}
		play("knock");
		const timers = [
			setTimeout(() => play("door"), OPENS),
			setTimeout(() => {
				play("match");
				burstFrom(door.current, { count: 70, up: 760, wide: 460 });
			}, CHEERS),
			setTimeout(
				() => burstFrom(door.current, { count: 40, up: 620 }),
				CHEERS + 420,
			),
		];
		return () => timers.forEach(clearTimeout);
	}, [still, id]);
}

function Door({
	door,
	photo,
}: {
	door: RefObject<HTMLDivElement | null>;
	photo: Photo;
}) {
	return (
		<div class="door" ref={door} aria-hidden="true">
			<span class="door-light" />
			<div class="door-room">
				<Picture photo={photo} alt="" />
			</div>
			<div class="door-leaf">
				<span class="door-window" />
				<span class="door-knob" />
			</div>
		</div>
	);
}

function Pair({ partner }: { partner: string }) {
	return (
		<div class="pair" aria-hidden="true">
			<Avatar name="You" size={64} />
			<span class="link">
				<HeartIcon size={22} />
			</span>
			<Avatar name={partner} size={64} />
		</div>
	);
}
