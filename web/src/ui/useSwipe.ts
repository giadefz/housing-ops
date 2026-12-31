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
	trail: { t: number; x: number; y: number }[];
}

interface Options {
	onSwipe: (choice: Choice) => void;
	/** The card was thrown up: it opens from where the finger left it. */
	onUp: (card: HTMLElement) => void;
	onDragging: (dragging: boolean) => void;
	/** The card has come far enough: letting it go now is a vote, or opens it. */
	onNear: () => void;
}

const reachOf = (card: HTMLElement): number =>
	Math.min(card.offsetWidth / 3, REACH_MOST);

/** Gives back whether letting go here is a vote, or opens the card. */
function paint({ card, lever }: Drag, dx: number, dy: number): boolean {
	const width = card.offsetWidth;
	const down = dy > 0 ? dy * 0.25 : dy;
	const up = Math.abs(dy) > Math.abs(dx) ? -dy : 0;
	const reach = reachOf(card);
	const clamp = (v: number) => String(Math.min(1, Math.max(0, v / reach)));
	card.style.setProperty("--dx", `${dx}px`);
	card.style.setProperty("--dy", `${down}px`);
	card.style.setProperty("--turn", `${(dx / width) * 12 * lever}deg`);
	card.style.setProperty("--swing", `${(dx / width) * 16}deg`);
	card.style.setProperty("--like", up > 0 ? "0" : clamp(dx));
	card.style.setProperty("--pass", up > 0 ? "0" : clamp(-dx));
	// The card underneath and the buttons follow the same pull.
	const around = card.closest<HTMLElement>(".explore")!.style;
	around.setProperty("--pull", up > 0 ? "0" : clamp(Math.abs(dx)));
	around.setProperty("--pull-like", up > 0 ? "0" : clamp(dx));
	around.setProperty("--pull-pass", up > 0 ? "0" : clamp(-dx));
	return Math.max(Math.abs(dx), up) >= reach;
}

function release(card: HTMLElement): void {
	card.classList.remove("dragging");
	card.removeAttribute("style");
}

function isLow(card: HTMLElement, y: number): boolean {
	const { top, height } = card.getBoundingClientRect();
	return y > top + height / 2;
}

/** What the finger asked for when it lifted, if anything: a vote, or the card opened. */
function verdict(
	drag: Drag,
	x: number,
	y: number,
	t: number,
): Choice | "up" | null {
	const dx = x - drag.x;
	const dy = y - drag.y;
	const recent = drag.trail.find((p) => t - p.t <= 100);
	const span = recent ? Math.max(16, t - recent.t) : 1;
	const vx = recent ? (x - recent.x) / span : 0;
	const vy = recent ? (y - recent.y) / span : 0;
	const reach = reachOf(drag.card);
	if (Math.abs(dx) >= Math.abs(dy)) {
		const flicked =
			Math.abs(vx) > FLICK &&
			Math.abs(dx) > FLICK_MIN &&
			Math.sign(vx) === Math.sign(dx);
		if (Math.abs(dx) <= reach && !flicked) return null;
		return dx > 0 ? "like" : "pass";
	}
	if (dy >= 0) return null;
	const flicked = vy < -FLICK && -dy > FLICK_MIN;
	return -dy > reach || flicked ? "up" : null;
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
				if (!drag.fromEdge) {
					drag.card.classList.add("dragging");
					drag.card.setPointerCapture(event.pointerId);
				}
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
				ended.moved && !ended.cancelled && !ended.fromEdge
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
				choice === "up" &&
				ended.card.isConnected &&
				ended.card.matches(".top")
			) {
				latest.current.onUp(ended.card);
				release(ended.card);
			} else if (
				choice &&
				choice !== "up" &&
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
			const card = (event.target as Element).closest<HTMLElement>(
				".card.top",
			);
			if (!card) return;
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
