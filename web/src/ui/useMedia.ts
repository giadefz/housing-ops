import { useEffect, useState } from "preact/hooks";

/** True while the screen answers to a media query. */
function useMedia(query: string): boolean {
	const [matches, setMatches] = useState(() => matchMedia(query).matches);
	useEffect(() => {
		const media = matchMedia(query);
		const update = () => setMatches(media.matches);
		update();
		media.addEventListener("change", update);
		return () => media.removeEventListener("change", update);
	}, [query]);
	return matches;
}

export const useReducedMotion = (): boolean =>
	useMedia("(prefers-reduced-motion: reduce)");

/** Room for the photo and everything about the home side by side. The same measure is in wide.css. */
export const useWide = (): boolean =>
	useMedia("(min-width: 1000px) and (min-height: 560px)");
