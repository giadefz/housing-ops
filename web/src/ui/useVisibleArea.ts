import type { RefObject } from "preact";
import { useEffect } from "preact/hooks";

/** Below this height the screen keeps only what is needed to talk. */
const SHORT = 500;

/**
 * Keeps a full-screen box inside what can be seen. iPhone does not resize the page
 * for its keyboard, it only covers it: there the visible area is followed by hand.
 */
export function useVisibleArea(box: RefObject<HTMLElement | null>): void {
	useEffect(() => {
		const element = box.current;
		if (!element) return;
		const update = () => {
			const view = window.visualViewport;
			// A pinch also shrinks the visible area, and is not a keyboard.
			const covered =
				!!view &&
				view.scale < 1.05 &&
				window.innerHeight - view.height > 80;
			const parent = element.offsetParent as HTMLElement | null;
			let top = "";
			let height = "";
			if (covered && parent) {
				const from = parent.getBoundingClientRect().top;
				const start = Math.max(0, view.offsetTop - from);
				const end = view.offsetTop + view.height - from;
				top = `${start}px`;
				height = `${Math.min(parent.clientHeight, end) - start}px`;
			}
			element.style.top = top;
			element.style.height = height;
			element.classList.toggle("covered", covered);
			element.classList.toggle("short", element.offsetHeight < SHORT);
		};
		update();
		const view = window.visualViewport;
		view?.addEventListener("resize", update);
		view?.addEventListener("scroll", update);
		window.addEventListener("resize", update);
		return () => {
			view?.removeEventListener("resize", update);
			view?.removeEventListener("scroll", update);
			window.removeEventListener("resize", update);
		};
	}, [box]);
}
