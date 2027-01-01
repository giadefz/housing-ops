import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { followFinger, type SwipeHandlers } from "./followFinger";

/** Drags the top card by changing its style only, so nothing is redrawn while the finger moves. */
export function useSwipe(
	stack: RefObject<HTMLElement | null>,
	handlers: SwipeHandlers,
): void {
	const latest = useRef(handlers);
	latest.current = handlers;

	useEffect(
		() =>
			stack.current
				? followFinger(stack.current, () => latest.current)
				: undefined,
		[stack],
	);
}
