import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";

const FOCUSABLE = 'button:not([disabled]), a[href], [tabindex="0"]';

/** A modal layer: takes the focus, keeps it, closes on Escape and gives the focus back. */
export function Dialog({
	label,
	className,
	from,
	covered = false,
	onClose,
	onKeyDown,
	children,
}: {
	label: string;
	className: string;
	/** What it grows out of, for the animation. */
	from?: DOMRect;
	/** True while another dialog is on top: that one gets the keys. */
	covered?: boolean;
	onClose: () => void;
	/** Keys of its own, besides Escape and Tab. */
	onKeyDown?: (event: KeyboardEvent) => void;
	children: ComponentChildren;
}) {
	const box = useRef<HTMLDivElement>(null);
	const close = useRef(onClose);
	close.current = onClose;
	const asleep = useRef(covered);
	asleep.current = covered;

	useLayoutEffect(() => {
		const before = document.activeElement as HTMLElement | null;
		const own = box.current;
		if (from && own) {
			const all = own.getBoundingClientRect();
			const gaps = {
				top: from.top - all.top,
				right: all.right - from.right,
				bottom: all.bottom - from.bottom,
				left: from.left - all.left,
			};
			for (const [side, gap] of Object.entries(gaps))
				own.style.setProperty(
					`--from-${side}`,
					`${Math.max(0, gap)}px`,
				);
		}
		own?.focus();
		return () => {
			requestAnimationFrame(() => {
				if (before?.isConnected) before.focus();
			});
		};
	}, []);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (asleep.current) return;
			if (event.key === "Escape") {
				event.preventDefault();
				close.current();
				return;
			}
			if (event.key !== "Tab" || !box.current) return;
			const items = [
				...box.current.querySelectorAll<HTMLElement>(FOCUSABLE),
			];
			const at = items.indexOf(document.activeElement as HTMLElement);
			const next = event.shiftKey
				? at <= 0
					? items.length - 1
					: at - 1
				: (at + 1) % items.length;
			event.preventDefault();
			items[next]?.focus();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	return (
		<div
			ref={box}
			class={className}
			role="dialog"
			aria-modal="true"
			aria-label={label}
			tabIndex={-1}
			inert={covered}
			onKeyDown={onKeyDown}
		>
			{children}
		</div>
	);
}
