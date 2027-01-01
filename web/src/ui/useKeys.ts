import { useEffect, useRef } from "preact/hooks";

/** Listens to the keys of the whole page, always with the handler of the last drawing. */
export function useKeys(handler: (event: KeyboardEvent) => void): void {
	const latest = useRef(handler);
	latest.current = handler;

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => latest.current(event);
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);
}
