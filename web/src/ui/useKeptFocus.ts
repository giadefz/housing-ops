import { useEffect, useRef } from "preact/hooks";

/**
 * When the control the keyboard was on goes away or is switched off, the focus would
 * fall to the page: it moves to something useful instead. A touch forgets what was
 * held, so a finger sees no ring.
 */
export function useKeptFocus(): void {
	const held = useRef<Element | null>(null);

	useEffect(() => {
		const hold = ({ target }: FocusEvent) => {
			const element = target as Element;
			held.current = element.matches(":focus-visible") ? element : null;
		};
		const forget = () => (held.current = null);
		document.addEventListener("focusin", hold);
		document.addEventListener("pointerdown", forget, true);
		return () => {
			document.removeEventListener("focusin", hold);
			document.removeEventListener("pointerdown", forget, true);
		};
	}, []);

	// After every change, and after the screens have placed the focus themselves.
	useEffect(() => {
		requestAnimationFrame(() => {
			const lost = held.current;
			if (!lost || document.activeElement !== document.body) return;
			if (lost.isConnected && !lost.matches(":disabled")) return;
			// A dialog gives the focus back itself, even when that is to the page.
			if (lost.closest('[role="dialog"]')) return;
			const near =
				(lost.isConnected &&
					lost.closest("form")?.querySelector("input")) ||
				document.querySelector<HTMLElement>(
					".shell .heart:not(:disabled)",
				) ||
				document.querySelector<HTMLElement>(".shell h2[tabindex]");
			near?.focus();
		});
	});
}
