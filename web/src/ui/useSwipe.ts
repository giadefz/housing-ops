import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import type { Choice } from "../model/types";

/** Gestures born this close to the side of the screen belong to the phone. */
const EDGE = 24;
/** Movement under this is still a tap. */
const SLOP = 8;
/** Pixels per millisecond that make a flick count on its own. */
const FLICK = 0.6;
const FLICK_MIN = 48;
/** On a wide screen a third of the card would be a long way for a hand. */
const REACH_MOST = 160;

interface Drag {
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

interface Options {
	onSwipe: (choice: Choice) => void;
	onDragging: (dragging: boolean) => void;
	/** The card has come far enough: letting it go now is a vote. */
	onNear: () => void;
}

const reachOf = (card: HTMLElement): number =>
	Math.min(card.offsetWidth / 3, REACH_MOST);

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

function release(card: HTMLElement): void {
	card.classList.remove("dragging");
	card.removeAttribute("style");
}

function isLow(card: HTMLElement, y: number): boolean {
	const { top, height } = card.getBoundingClientRect();
	return y > top + height / 2;
}

/** The vote the finger asked for when it lifted, if any. */
function verdict(drag: Drag, x: number, y: number, t: number): Choice | null {
	const dx = x - drag.x;
	const dy = y - drag.y;
	const recent = drag.trail.find((p) => t - p.t <= 100);
	const span = recent ? Math.max(16, t - recent.t) : 1;
	const vx = recent ? (x - recent.x) / span : 0;
	const reach = reachOf(drag.card);
	if (Math.abs(dx) < Math.abs(dy)) return null;
	const flicked =
		Math.abs(vx) > FLICK &&
		Math.abs(dx) > FLICK_MIN &&
		Math.sign(vx) === Math.sign(dx);
	if (Math.abs(dx) <= reach && !flicked) return null;
	return dx > 0 ? "like" : "pass";
}

/** Drags the top card by changing its style only, so nothing is redrawn while the finger moves. */
export function useSwipe(
	stack: RefObject<HTMLElement | null>,
	options: Options,
): void {
	const latest = useRef(options);
	latest.current = options;

	useEffect(() => {
		const root = stack.current;
		if (!root) return;
		let drag: Drag | null = null;
		let quietUntil = 0;

		const cancel = () => {
			if (!drag || drag.cancelled) return;
			drag.cancelled = true;
			release(drag.card);
		};

		const finish = () => {
			drag = null;
			root.closest(".explore")!.removeAttribute("style");
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", up);
			window.removeEventListener("pointercancel", abort);
			window.removeEventListener("pointerdown", second, true);
			latest.current.onDragging(false);
		};

		const move = (event: PointerEvent) => {
			if (!drag || drag.cancelled || event.pointerId !== drag.id) return;
			const dx = event.clientX - drag.x;
			const dy = event.clientY - drag.y;
			if (!drag.moved) {
				if (Math.hypot(dx, dy) < SLOP) return;
				drag.moved = true;
				// Up and down the card scrolls. A finger does it by itself; a mouse is helped.
				if (Math.abs(dy) > Math.abs(dx)) {
					if (event.pointerType !== "mouse") return cancel();
					drag.scrolled = drag.card.querySelector(".scroll")!;
					drag.scrollTop = drag.scrolled.scrollTop;
				}
				if (!drag.fromEdge && !drag.scrolled) {
					drag.card.classList.add("dragging");
					drag.card.setPointerCapture(event.pointerId);
				}
			}
			if (drag.scrolled) {
				drag.scrolled.scrollTop = drag.scrollTop - dy;
				return;
			}
			drag.trail.push({
				t: event.timeStamp,
				x: event.clientX,
				y: event.clientY,
			});
			if (drag.trail.length > 24) drag.trail.shift();
			if (drag.fromEdge) return;
			const near = paint(drag, dx, dy);
			if (near && !drag.near) latest.current.onNear();
			drag.near = near;
		};

		const up = (event: PointerEvent) => {
			if (!drag || event.pointerId !== drag.id) return;
			const ended = drag;
			// A drag or a cancelled gesture must not also count as a tap.
			if (ended.moved || ended.cancelled)
				quietUntil = performance.now() + 300;
			const choice =
				ended.moved &&
				!ended.cancelled &&
				!ended.fromEdge &&
				!ended.scrolled
					? verdict(
							ended,
							event.clientX,
							event.clientY,
							event.timeStamp,
						)
					: null;
			finish();
			// A key may have voted this card away while the finger held it.
			if (
				choice &&
				ended.card.isConnected &&
				ended.card.matches(".top")
			) {
				ended.card.classList.remove("dragging");
				latest.current.onSwipe(choice);
			} else if (ended.moved) release(ended.card);
		};

		const abort = (event: PointerEvent) => {
			if (!drag || event.pointerId !== drag.id) return;
			cancel();
			finish();
		};

		const second = (event: PointerEvent) => {
			if (drag && event.pointerId !== drag.id) cancel();
		};

		const down = (event: PointerEvent) => {
			if (drag || !event.isPrimary || event.button !== 0) return;
			const target = event.target as Element;
			const card = target.closest<HTMLElement>(".card.top");
			// The row of photos and the map move by themselves.
			if (!card || target.closest(".thumbs, .map")) return;
			drag = {
				id: event.pointerId,
				card,
				x: event.clientX,
				y: event.clientY,
				moved: false,
				cancelled: false,
				fromEdge:
					event.clientX < EDGE ||
					event.clientX > window.innerWidth - EDGE,
				lever: isLow(card, event.clientY) ? -1 : 1,
				near: false,
				scrollTop: 0,
				trail: [
					{
						t: event.timeStamp,
						x: event.clientX,
						y: event.clientY,
					},
				],
			};
			window.addEventListener("pointermove", move);
			window.addEventListener("pointerup", up);
			window.addEventListener("pointercancel", abort);
			window.addEventListener("pointerdown", second, true);
			latest.current.onDragging(true);
		};

		const swallow = (event: MouseEvent) => {
			// Clicks made with the keyboard have no detail and always pass.
			if (event.detail > 0 && performance.now() < quietUntil) {
				event.preventDefault();
				event.stopPropagation();
			}
		};

		root.addEventListener("pointerdown", down);
		root.addEventListener("click", swallow, true);
		return () => {
			if (drag) finish();
			root.removeEventListener("pointerdown", down);
			root.removeEventListener("click", swallow, true);
		};
	}, [stack]);
}
