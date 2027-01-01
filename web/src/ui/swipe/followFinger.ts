import type { Choice } from "../../model/types";
import {
	cancelDrag,
	moveDrag,
	release,
	startDrag,
	verdict,
	type Drag,
} from "./drag";

/** Clicks this soon after a drag are its tail, in milliseconds. */
const QUIET = 300;

export interface SwipeHandlers {
	onSwipe: (choice: Choice) => void;
	onDragging: (dragging: boolean) => void;
	/** The card has come far enough: letting it go now is a vote. */
	onNear: () => void;
}

/** Listens to the fingers on the stack of cards. Gives back what stops it. */
export function followFinger(
	root: HTMLElement,
	handlers: () => SwipeHandlers,
): () => void {
	let drag: Drag | null = null;
	let quietUntil = 0;

	const finish = () => {
		drag = null;
		root.closest(".explore")!.removeAttribute("style");
		window.removeEventListener("pointermove", move);
		window.removeEventListener("pointerup", up);
		window.removeEventListener("pointercancel", abort);
		window.removeEventListener("pointerdown", second, true);
		handlers().onDragging(false);
	};

	const move = (event: PointerEvent) => {
		if (!drag || drag.cancelled || event.pointerId !== drag.id) return;
		if (moveDrag(drag, event)) handlers().onNear();
	};

	const up = (event: PointerEvent) => {
		if (!drag || event.pointerId !== drag.id) return;
		const ended = drag;
		// A drag or a cancelled gesture must not also count as a tap.
		if (ended.moved || ended.cancelled)
			quietUntil = performance.now() + QUIET;
		const choice = verdict(ended, event);
		finish();
		// A key may have voted this card away while the finger held it.
		if (choice && ended.card.isConnected && ended.card.matches(".top")) {
			ended.card.classList.remove("dragging");
			handlers().onSwipe(choice);
		} else if (ended.moved) release(ended.card);
	};

	const abort = (event: PointerEvent) => {
		if (!drag || event.pointerId !== drag.id) return;
		cancelDrag(drag);
		finish();
	};

	const second = (event: PointerEvent) => {
		if (drag && event.pointerId !== drag.id) cancelDrag(drag);
	};

	const down = (event: PointerEvent) => {
		if (drag || !event.isPrimary || event.button !== 0) return;
		const target = event.target as Element;
		const card = target.closest<HTMLElement>(".card.top");
		// The row of photos and the map move by themselves.
		if (!card || target.closest(".thumbs, .map")) return;
		drag = startDrag(event, card);
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", up);
		window.addEventListener("pointercancel", abort);
		window.addEventListener("pointerdown", second, true);
		handlers().onDragging(true);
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
}
