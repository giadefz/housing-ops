import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { placeLabel, priceLabel, titleOf } from "./model/format";
import type { Deck, DeckCard, Home, Match, Me } from "./model/types";
import { DetailsSheet } from "./screens/DetailsSheet";
import { Explore, type Leaving } from "./screens/Explore";
import { MatchList } from "./screens/MatchList";
import { MatchScreen } from "./screens/MatchScreen";
import { NavBar, type Tab } from "./screens/NavBar";
import { Profile } from "./screens/Profile";
import type { HomeSource } from "./source/HomeSource";
import type { Action } from "./ui/HomeCard";
import { Logo } from "./ui/Logo";
import { partnerText } from "./ui/PartnerStrip";
import { useReducedMotion } from "./ui/useReducedMotion";

/** A second press this soon is a double tap, not a second vote. */
const PRESS_GAP = 350;

const SAID: Record<Action, string> = {
	pass: "Passed",
	like: "Liked",
	favourite: "Marked as favourite",
	boost: "Liked and sent",
};

const newKey = () =>
	`${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function App({
	source,
	onReset,
}: {
	source: HomeSource;
	/** Only the demo can start over. */
	onReset?: () => Promise<void>;
}) {
	const [me, setMe] = useState<Me>();
	const [deck, setDeck] = useState<Deck>();
	const [matches, setMatches] = useState<Match[]>([]);
	const [tab, setTab] = useState<Tab>("explore");
	const [sheet, setSheet] = useState<DeckCard | null>(null);
	const [celebrating, setCelebrating] = useState<Match | null>(null);
	const [leaving, setLeaving] = useState<Leaving[]>([]);
	const [returned, setReturned] = useState<{
		id: string;
		action: Action;
	} | null>(null);
	const [dragging, setDragging] = useState(false);
	const [notice, setNotice] = useState("");
	const [toast, setToast] = useState<{ text: string; key: string }>();
	const reducedMotion = useReducedMotion();

	const shown = useRef<Deck>(undefined);
	/** The card that must stay on top whatever arrives. */
	const pinned = useRef<string>(undefined);
	/** Homes with a vote on its way: a stale deck must not bring them back. */
	const inFlight = useRef(new Set<string>());
	const sentSeen = useRef<Set<string>>(undefined);
	const latestRefresh = useRef(0);
	const quietUntil = useRef(0);
	const partnerName = useRef("");
	partnerName.current = me?.partner?.name ?? "";

	const show = useCallback((next: Deck) => {
		shown.current = next;
		pinned.current = next.cards[0]?.home.id;
		setDeck(next);
	}, []);

	const refresh = useCallback(async () => {
		const turn = ++latestRefresh.current;
		const [next, found] = await Promise.all([
			source.deck(),
			source.matches(),
		]);
		if (turn !== latestRefresh.current) return;

		const cards = next.cards.filter(
			(c) => !inFlight.current.has(c.home.id),
		);
		const held = cards.findIndex((c) => c.home.id === pinned.current);
		if (held > 0) cards.unshift(...cards.splice(held, 1));

		const sent = cards.filter((c) => c.partner === "sent");
		const known = sentSeen.current;
		const arrived = known && sent.find((c) => !known.has(c.home.id));
		sentSeen.current = new Set([
			...(known ?? []),
			...sent.map((c) => c.home.id),
		]);
		if (arrived) {
			const text = `${partnerName.current} sent you a home. It comes next.`;
			setToast({ text, key: newKey() });
			setNotice(text);
		}

		show({ ...next, cards });
		setMatches(found);
	}, [source, show]);

	useEffect(() => {
		void source.me().then(setMe);
		void refresh();
		return source.subscribe(() => void refresh());
	}, [source, refresh]);

	// The match screen appears once for each match, as soon as no finger is on a card.
	useEffect(() => {
		if (celebrating || dragging) return;
		const news = matches.find((m) => !m.announced);
		if (!news) return;
		setSheet(null);
		setCelebrating(news);
		setMatches((all) =>
			all.map((m) => (m.id === news.id ? { ...m, announced: true } : m)),
		);
		void source.acknowledge(news.id, newKey());
	}, [matches, celebrating, dragging, source]);

	useEffect(() => {
		if (!toast) return;
		const timer = setTimeout(() => setToast(undefined), 2600);
		return () => clearTimeout(timer);
	}, [toast]);

	const gone = useCallback((key: string) => {
		setLeaving((all) => all.filter((l) => l.key !== key));
	}, []);

	const vote = useCallback(
		async (action: Action) => {
			const current = shown.current;
			const top = current?.cards[0];
			if (!current || !top) return;
			const { id } = top.home;
			const next = current.cards[1];
			const key = newKey();
			const partner = partnerName.current;

			inFlight.current.add(id);
			show({ ...current, canUndo: true, cards: current.cards.slice(1) });
			setReturned(null);
			if (!reducedMotion) {
				setLeaving((all) => [...all, { card: top, action, key }]);
				// In case the animation never ends, as in a hidden tab.
				setTimeout(() => gone(key), 800);
			}
			setToast(
				action === "boost"
					? { text: `Sent to ${partner}`, key }
					: undefined,
			);
			setNotice(
				`${SAID[action]}: ${titleOf(top.home)}. ` +
					(next
						? `Now showing ${titleOf(next.home)}, ${priceLabel(next.home.price)}, ${placeLabel(next.home)}. ${
								next.partner
									? partnerText(next.partner, partner)
									: ""
							}`
						: "No more homes to see."),
			);

			try {
				if (action === "boost") await source.boost(id, key);
				else await source.vote(id, action, key);
			} catch {
				setNotice("That vote was not saved. Please try again.");
			} finally {
				inFlight.current.delete(id);
				await refresh();
			}
		},
		[reducedMotion, source, refresh, show, gone],
	);

	// Timed by when the press happened, not by when a busy phone got round to it.
	const guarded = useCallback((at: number, action: () => void) => {
		if (at < quietUntil.current) return;
		quietUntil.current = at + PRESS_GAP;
		action();
	}, []);

	const undo = useCallback(async () => {
		const undone = await source.undo(newKey());
		if (!undone) return;
		const action = undone.boosted ? "boost" : undone.choice;
		pinned.current = undone.homeId;
		setLeaving((all) =>
			all.filter((l) => l.card.home.id !== undone.homeId),
		);
		setReturned({ id: undone.homeId, action });
		await refresh();
		const back = shown.current?.cards[0];
		if (back) setNotice(`Vote removed. Back to ${titleOf(back.home)}.`);
	}, [source, refresh]);

	const openHome = useCallback(
		async (home: Home) => {
			const card = await source.home(home.id);
			if (card) setSheet(card);
		},
		[source],
	);

	const reset = onReset
		? async () => {
				await onReset();
				pinned.current = undefined;
				sentSeen.current = undefined;
				setLeaving([]);
				setReturned(null);
				setToast(undefined);
				await refresh();
				setTab("explore");
				setNotice("Demo reset. All homes are back.");
			}
		: undefined;

	const modal = sheet !== null || celebrating !== null;

	return (
		<div class="app">
			<div class="shell" inert={modal}>
				<header>
					<Logo size={34} />
					<h1>CasaMatch</h1>
				</header>
				{me && deck && (
					<>
						{tab === "explore" && (
							<Explore
								me={me}
								deck={deck}
								leaving={leaving}
								returned={returned}
								blocked={modal}
								matchCount={matches.length}
								onVote={vote}
								onPress={(action, at) =>
									guarded(at, () => void vote(action))
								}
								onUndo={(at) => guarded(at, () => void undo())}
								onDetails={setSheet}
								onGone={gone}
								onDragging={setDragging}
								onMatches={() => setTab("matches")}
							/>
						)}
						{tab === "matches" && (
							<MatchList
								heading="Matches"
								matches={matches}
								onOpen={openHome}
							/>
						)}
						{tab === "chat" && (
							<MatchList
								heading="Chat"
								matches={matches}
								preview="No messages yet"
								onOpen={openHome}
							/>
						)}
						{tab === "profile" && (
							<Profile me={me} onReset={reset} />
						)}
						<NavBar
							tab={tab}
							matches={matches.length}
							onTab={setTab}
						/>
					</>
				)}
			</div>
			<span class="demo">Demo</span>
			{toast && (
				<p key={toast.key} class="toast" aria-hidden="true">
					{toast.text}
				</p>
			)}
			{sheet && (
				<DetailsSheet
					card={sheet}
					partnerName={me?.partner?.name ?? ""}
					onClose={() => setSheet(null)}
				/>
			)}
			{celebrating && me && (
				<MatchScreen
					match={celebrating}
					me={me}
					onInfo={() => {
						const { home } = celebrating;
						setCelebrating(null);
						void openHome(home);
					}}
					onClose={() => setCelebrating(null)}
				/>
			)}
			<p class="sr-only" role="status">
				{notice}
			</p>
		</div>
	);
}
