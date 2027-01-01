import type { Choice } from "../../model/types";

/** Gestures born this close to the side of the screen belong to the phone. */
const EDGE = 24;
/** Movement under this is still a tap. */
const SLOP = 8;
/** Pixels per millisecond that make a flick count on its own. */
const FLICK = 0.6;
const FLICK_MIN = 48;
/** How far back the speed of a flick is measured, in milliseconds. */
const RECENT = 100;
const TRAIL_MOST = 24;
/** On a wide screen a third of the card would be a long way for a hand. */
const REACH_MOST = 160;

/** A finger, or a mouse, holding the top card. */
export interface Drag {
	id: number;
	card: HTMLElement;
	x: number;
	y: number;
	moved: boolean;
	cancelled: boolean;
	fromEdge: boolean;
	/** 1 when it is held by its upper half, -1 by the lower one: it turns around the finger. */
	lever: 1 | -1;
	near: boolean;
	/** What a mouse is scrolling, and where it was. */
	scrolled?: Element;
	scrollTop: number;
	trail: { t: number; x: number; y: number }[];
}

const reachOf = (card: HTMLElement): number =>
	Math.min(card.offsetWidth / 3, REACH_MOST);

function isLow(card: HTMLElement, y: number): boolean {
	const { top, height } = card.getBoundingClientRect();
	return y > top + height / 2;
}

const pointOf = (event: PointerEvent) => ({
	t: event.timeStamp,
	x: event.clientX,
	y: event.clientY,
});

export function startDrag(event: PointerEvent, card: HTMLElement): Drag {
	const { clientX: x, clientY: y } = event;
	return {
		id: event.pointerId,
		card,
		x,
		y,
		moved: false,
		cancelled: false,
		fromEdge: x < EDGE || x > window.innerWidth - EDGE,
		lever: isLow(card, y) ? -1 : 1,
		near: false,
		scrollTop: 0,
		trail: [pointOf(event)],
	};
}

export function cancelDrag(drag: Drag): void {
	if (drag.cancelled) return;
	drag.cancelled = true;
	release(drag.card);
}

/** The first movement says what the gesture is: a vote, a scroll, or nothing of ours. */
function begin(drag: Drag, event: PointerEvent, dx: number, dy: number): void {
	drag.moved = true;
	// Up and down the card scrolls. A finger does it by itself; a mouse is helped.
	if (Math.abs(dy) > Math.abs(dx)) {
		if (event.pointerType !== "mouse") return cancelDrag(drag);
		drag.scrolled = drag.card.querySelector(".scroll")!;
		drag.scrollTop = drag.scrolled.scrollTop;
	}
	if (!drag.fromEdge && !drag.scrolled) {
		drag.card.classList.add("dragging");
		drag.card.setPointerCapture(event.pointerId);
	}
}

/** Follows the finger. True when the card has just come far enough to be a vote. */
export function moveDrag(drag: Drag, event: PointerEvent): boolean {
	const dx = event.clientX - drag.x;
	const dy = event.clientY - drag.y;
	if (!drag.moved) {
		if (Math.hypot(dx, dy) < SLOP) return false;
		begin(drag, event, dx, dy);
		if (drag.cancelled) return false;
	}
	if (drag.scrolled) {
		drag.scrolled.scrollTop = drag.scrollTop - dy;
		return false;
	}
	drag.trail.push(pointOf(event));
	if (drag.trail.length > TRAIL_MOST) drag.trail.shift();
	if (drag.fromEdge) return false;
	const was = drag.near;
	drag.near = paint(drag, dx, dy);
	return drag.near && !was;
}

/** Gives back whether letting go here is a vote. */
function paint({ card, lever }: Drag, dx: number, dy: number): boolean {
	const width = card.offsetWidth;
	const reach = reachOf(card);
	const clamp = (v: number) => String(Math.min(1, Math.max(0, v / reach)));
	card.style.setProperty("--dx", `${dx}px`);
	card.style.setProperty("--dy", `${dy * 0.25}px`);
	card.style.setProperty("--turn", `${(dx / width) * 12 * lever}deg`);
	card.style.setProperty("--swing", `${(dx / width) * 16}deg`);
	card.style.setProperty("--like", clamp(dx));
	card.style.setProperty("--pass", clamp(-dx));
	// The card underneath and the buttons follow the same pull.
	const around = card.closest<HTMLElement>(".explore")!.style;
	around.setProperty("--pull", clamp(Math.abs(dx)));
	around.setProperty("--pull-like", clamp(dx));
	around.setProperty("--pull-pass", clamp(-dx));
	return Math.abs(dx) >= reach;
}

/** Puts the card back where it was. */
export function release(card: HTMLElement): void {
	card.classList.remove("dragging");
	card.removeAttribute("style");
}

/** The vote the finger asked for when it lifted, if any. */
export function verdict(drag: Drag, event: PointerEvent): Choice | null {
	if (!drag.moved || drag.cancelled || drag.fromEdge || drag.scrolled)
		return null;
	const { t, x, y } = pointOf(event);
	const dx = x - drag.x;
	const dy = y - drag.y;
	if (Math.abs(dx) < Math.abs(dy)) return null;
	const recent = drag.trail.find((p) => t - p.t <= RECENT);
	const span = recent ? Math.max(16, t - recent.t) : 1;
	const vx = recent ? (x - recent.x) / span : 0;
	const flicked =
		Math.abs(vx) > FLICK &&
		Math.abs(dx) > FLICK_MIN &&
		Math.sign(vx) === Math.sign(dx);
	if (Math.abs(dx) <= reachOf(drag.card) && !flicked) return null;
	return dx > 0 ? "like" : "pass";
}
