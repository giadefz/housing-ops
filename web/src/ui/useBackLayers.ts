import { useEffect, useRef } from "preact/hooks";

const depthOf = (state: unknown): number =>
	(state as { layers?: number } | null)?.layers ?? 0;

/**
 * Makes the phone's "back" close the top layer: one history entry per open layer,
 * never a new address. `keep` tells how many layers must stay open.
 */
export function useBackLayers(depth: number, onBack: (keep: number) => void) {
	const latest = useRef({ depth, onBack });
	latest.current = { depth, onBack };
	/** Set while our own step back is on its way. */
	const stepping = useRef(0);

	const settle = useRef(() => {
		if (stepping.current) return;
		try {
			const want = latest.current.depth;
			let at = depthOf(history.state);
			while (at < want) history.pushState({ layers: ++at }, "");
			if (at > want) {
				// In case the browser never reports the step.
				stepping.current = window.setTimeout(
					() => (stepping.current = 0),
					1000,
				);
				history.go(want - at);
			}
		} catch {
			// A sandboxed frame has no history: the buttons still work.
		}
	});

	useEffect(() => {
		const onPop = (event: PopStateEvent) => {
			if (stepping.current) {
				clearTimeout(stepping.current);
				stepping.current = 0;
				settle.current();
			} else if (depthOf(event.state) < latest.current.depth)
				latest.current.onBack(depthOf(event.state));
			else settle.current();
		};
		window.addEventListener("popstate", onPop);
		return () => window.removeEventListener("popstate", onPop);
	}, []);

	useEffect(() => settle.current(), [depth]);
}
