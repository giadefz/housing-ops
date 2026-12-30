import { useCallback, useEffect, useState } from "preact/hooks";
import type { Match } from "../model/types";
import type { HomeSource } from "../source/HomeSource";

const POLL_MS = 15_000;
const SEEN_KEY = "casamatch-seen-matches";

function readSeen(): string[] | null {
	try {
		return JSON.parse(localStorage.getItem(SEEN_KEY) ?? "null");
	} catch {
		return null;
	}
}

/** The homes in common, and which of them have not been celebrated in this browser. */
export function useMatches(source: HomeSource) {
	const [matches, setMatches] = useState<Match[]>([]);
	const [seen, setSeen] = useState(readSeen);

	useEffect(() => {
		const read = async () => {
			if (document.hidden) return;
			// What is on screen stays when the server does not answer.
			const found = await source.matches().catch(() => undefined);
			if (!found) return;
			const ids = found.map((match) => match.card.home.id);
			setMatches(found);
			// A new browser has nothing to announce; a match that ended can be news again.
			setSeen((old) => old?.filter((id) => ids.includes(id)) ?? ids);
		};
		void read();
		const timer = setInterval(read, POLL_MS);
		const unsubscribe = source.subscribe(() => void read());
		return () => {
			clearInterval(timer);
			unsubscribe();
		};
	}, [source]);

	useEffect(() => {
		try {
			if (seen) localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
		} catch {
			// Without storage the match screen may come back after a reload.
		}
	}, [seen]);

	const celebrate = useCallback(
		() => setSeen(matches.map((match) => match.card.home.id)),
		[matches],
	);
	const news = matches.filter(
		(match) =>
			!match.closed && seen?.includes(match.card.home.id) === false,
	);
	return { matches, news, celebrate };
}
