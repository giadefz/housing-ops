import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { cheer, play } from "./fx/play";
import { placeLabel, priceLabel, titleOf } from "./model/format";
import type {
	Choice,
	Deck,
	DeckCard,
	Digest,
	Place,
	ProfileDraft,
} from "./model/types";
import { DetailsSheet } from "./screens/DetailsSheet";
import { Explore, type Leaving } from "./screens/Explore";
import { Likes } from "./screens/Likes";
import { Matches } from "./screens/Matches";
import { MatchScreen } from "./screens/MatchScreen";
import { NavBar, type Tab } from "./screens/NavBar";
import { Profile } from "./screens/Profile";
import { ProfileSetup } from "./screens/ProfileSetup";
import { ProfileMissingError, type HomeSource } from "./source/HomeSource";
import type { Action } from "./ui/HomeCard";
import { Logo } from "./ui/Logo";
import { PhotoViewer } from "./ui/PhotoViewer";
import { useBackLayers } from "./ui/useBackLayers";
import { useKeptFocus } from "./ui/useKeptFocus";
import { useMatches } from "./ui/useMatches";
import { useReducedMotion, useWide } from "./ui/useMedia";
import { PlaceContext } from "./ui/useTrip";

/** A second press this soon is a double tap, not a second vote. */
const PRESS_GAP = 350;

const SAID: Record<Action, string> = {
	pass: "Passed",
	like: "Liked",
	favourite: "Marked as favourite",
};

const newKey = () =>
	`${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function App({ source }: { source: HomeSource }) {
	const [deck, setDeck] = useState<Deck>();
	const [digest, setDigest] = useState<Digest>();
	const [liked, setLiked] = useState<DeckCard[]>();
	const [tab, setTab] = useState<Tab>("explore");
	const [sheet, setSheet] = useState<DeckCard | null>(null);
	/** Where the card was when it opened: the sheet grows out of it. */
	const [grown, setGrown] = useState<DOMRect>();
	/** The last photo turned to, and of which home: every other home shows its first one. */
	const [photo, setPhoto] = useState({ id: "", at: 0 });
	/** That photo takes the whole screen. */
	const [zoomed, setZoomed] = useState(false);
	const [leaving, setLeaving] = useState<Leaving[]>([]);
	const [dragging, setDragging] = useState(false);
	const { matches, news, celebrate } = useMatches(source);
	const [lastVote, setLastVote] = useState<{
		card: DeckCard;
		action: Choice;
	} | null>(null);
	/** The card an undo has just brought back, and the vote it left with. */
	const [returned, setReturned] = useState<typeof lastVote>(null);
	const [toast, setToast] = useState<string>();
	const [notice, setNotice] = useState("");
	const [error, setError] = useState<string>();
	const [needsProfile, setNeedsProfile] = useState(false);
	const reducedMotion = useReducedMotion();
	const wide = useWide();
	useKeptFocus();

	const shown = useRef<Deck>(undefined);
	/** The card that must stay on top whatever arrives. */
	const pinned = useRef<string>(undefined);
	/** Homes with a vote on its way: a stale deck must not bring them back. */
	const inFlight = useRef(new Set<string>());
	/** The card an undo brought back: it stays on top until it is voted again. */
	const undone = useRef<DeckCard>(undefined);
	const latestRefresh = useRef(0);
	const quietUntil = useRef(0);

	const show = useCallback((next: Deck) => {
		shown.current = next;
		pinned.current = next.cards[0]?.home.id;
		setDeck(next);
	}, []);

	const refresh = useCallback(async () => {
		const turn = ++latestRefresh.current;
		try {
			const [next, who] = await Promise.all([
				source.deck(),
				source.digest(),
			]);
			if (turn !== latestRefresh.current) return;
			const cards = next.cards.filter(
				(card) => !inFlight.current.has(card.home.id),
			);
			const held = cards.findIndex(
				(card) => card.home.id === pinned.current,
			);
			if (held > 0) cards.unshift(...cards.splice(held, 1));
			else if (held < 0 && undone.current) cards.unshift(undone.current);
			show({ ...next, cards });
			setDigest(who);
			setNeedsProfile(false);
			setError(undefined);
		} catch (reason) {
			if (reason instanceof ProfileMissingError) {
				setNeedsProfile(true);
				setError(undefined);
				return;
			}
			if (turn !== latestRefresh.current) return;
			setError(
				reason instanceof Error
					? reason.message
					: "Could not load homes",
			);
		}
	}, [source, show]);

	useEffect(() => {
		if (tab !== "likes" || !digest) return;
		let current = true;
		setLiked(undefined);
		void source.liked().then(
			(cards) => {
				if (current) setLiked(cards);
			},
			() => {
				if (current) setLiked([]);
			},
		);
		return () => {
			current = false;
		};
	}, [source, tab, digest]);

	useEffect(() => {
		void refresh();
		return source.subscribe(() => void refresh());
	}, [source, refresh]);

	const gone = useCallback((key: string) => {
		setLeaving((all) => all.filter((entry) => entry.key !== key));
	}, []);

	/** Something went wrong: said to the eye and to a screen reader. */
	const warn = useCallback((text: string) => {
		setToast(text);
		setNotice(text);
	}, []);

	useEffect(() => {
		if (!toast) return;
		const timer = setTimeout(() => setToast(undefined), 2600);
		return () => clearTimeout(timer);
	}, [toast]);

	/** Brings a card back on top, from the side it left by. */
	const putBack = useCallback(
		(from: { card: DeckCard; action: Choice }) => {
			const { card } = from;
			const other = (entry: DeckCard) => entry.home.id !== card.home.id;
			undone.current = card;
			setReturned(from);
			setLeaving((all) => all.filter((entry) => other(entry.card)));
			show({ cards: [card, ...shown.current!.cards.filter(other)] });
		},
		[show],
	);

	const vote = useCallback(
		async (action: Action) => {
			const current = shown.current;
			const top = current?.cards[0];
			if (!current || !top) return;
			const { id } = top.home;
			const next = current.cards[1];
			const key = newKey();
			inFlight.current.add(id);
			undone.current = undefined;
			setReturned(null);
			setLastVote({ card: top, action });
			if (action === "like")
				cheer("yes", document.querySelector(".heart .disc"), {
					count: 10,
					up: 560,
					wide: 130,
					shapes: ["heart"],
				});
			else play(action === "pass" ? "no" : "save");
			show({ ...current, cards: current.cards.slice(1) });
			if (!reducedMotion) {
				setLeaving((all) => [...all, { card: top, action, key }]);
				setTimeout(() => gone(key), 800);
			}
			setNotice(
				`${SAID[action]}: ${titleOf(top.home)}. ` +
					(next
						? `Now showing ${titleOf(next.home)}, ${priceLabel(next.home.price)}, ${placeLabel(next.home)}.`
						: "No more homes to see."),
			);
			try {
				await source.vote(top, action);
			} catch {
				setLastVote(null);
				putBack({ card: top, action });
				warn("That vote was not saved. Please try again.");
			} finally {
				inFlight.current.delete(id);
				await refresh();
			}
		},
		[reducedMotion, source, refresh, show, gone, warn, putBack],
	);

	const undo = useCallback(async () => {
		if (!lastVote || !shown.current) return;
		const { card } = lastVote;
		play("back");
		setLastVote(null);
		putBack(lastVote);
		setNotice(`Vote removed. Back to ${titleOf(card.home)}.`);
		try {
			await source.undo(card);
		} catch {
			undone.current = undefined;
			setLastVote((later) => later ?? lastVote);
			warn("That vote was not removed. Please try again.");
			await refresh();
		}
	}, [lastVote, source, refresh, warn, putBack]);

	// Timed by when the press happened, not by when a busy phone got round to it.
	const guarded = useCallback((at: number, action: () => void) => {
		if (at < quietUntil.current) return;
		quietUntil.current = at + PRESS_GAP;
		action();
	}, []);

	const requestViewing = useCallback(
		async (card: DeckCard) => {
			await source.requestViewing(card);
			play("save");
			setSheet((open) => open && { ...card, viewingRequested: true });
			setNotice(`Viewing requested: ${titleOf(card.home)}.`);
			void refresh();
		},
		[source, refresh],
	);

	const scan = useCallback(async () => {
		const result = await source.scan();
		await refresh();
		return result;
	}, [source, refresh]);

	const createProfile = useCallback(
		async (input: ProfileDraft) => {
			await source.createProfile(input);
			setNeedsProfile(false);
			await refresh();
		},
		[source, refresh],
	);

	const setPlace = useCallback(
		async (place: Place | null) => {
			await source.setPlace(place);
			setDigest(
				(now) => now && { ...now, profile: { ...now.profile, place } },
			);
			setNotice(
				place ? "Your place is saved." : "Your place is removed.",
			);
			// Overtakes a reading that began before and still has the old place.
			void refresh();
		},
		[source, refresh],
	);

	const closeSheet = useCallback(() => {
		setSheet(null);
		setGrown(undefined);
		setZoomed(false);
	}, []);

	// The match screen waits until no finger is on a card.
	const fresh = dragging || zoomed ? undefined : news[0];
	const match = matches.find(({ card }) => card.home.id === sheet?.home.id);
	// Bottom to top: the phone's "back" closes from the top.
	const layers = [
		sheet && closeSheet,
		zoomed && (() => setZoomed(false)),
		fresh && celebrate,
	].filter((close) => !!close);
	useBackLayers(layers.length, (keep) =>
		layers.slice(keep).forEach((close) => close()),
	);

	const photoAt = (id: string) => (photo.id === id ? photo.at : 0);
	/** The home to vote on. */
	const top = deck?.cards[0]?.home;
	const header = (
		<header>
			<Logo size={34} />
			<h1>CasaMatch</h1>
			{tab === "explore" && top && top.photos.length > 1 && (
				<div class="ticks" aria-hidden="true">
					{top.photos.map((_, at) => (
						<span
							key={at}
							class={at === photoAt(top.id) ? "on" : ""}
						/>
					))}
				</div>
			)}
		</header>
	);

	if (needsProfile)
		return (
			<div class="app">
				<div class="shell">
					{header}
					<ProfileSetup onCreate={createProfile} />
				</div>
				<p class="sr-only" role="status">
					{notice}
				</p>
			</div>
		);

	if (error && (!deck || !digest))
		return (
			<div class="app">
				<div class="shell">
					{header}
					<main class="page">
						<h2 tabIndex={-1}>Could not load homes</h2>
						<p class="about">{error}</p>
						<button
							type="button"
							class="primary"
							onClick={() => void refresh()}
						>
							Try again
						</button>
					</main>
				</div>
			</div>
		);

	if (!deck || !digest)
		return (
			<div class="app">
				<div class="shell">
					{header}
					<main class="page">
						<h2 tabIndex={-1}>Loading…</h2>
					</main>
				</div>
			</div>
		);

	const modal = layers.length > 0;
	const showPhoto = (id: string, at: number) => setPhoto({ id, at });
	const looked = sheet?.home ?? top;

	return (
		<PlaceContext.Provider value={digest.profile.place ?? undefined}>
			<div class="app">
				<div class="shell" inert={modal}>
					{header}
					{tab === "explore" && (
						<Explore
							deck={deck}
							leaving={leaving}
							returned={returned}
							canUndo={lastVote !== null}
							blocked={modal}
							onVote={vote}
							onPress={(action, at) =>
								guarded(at, () => void vote(action))
							}
							onUndo={(at) => guarded(at, () => void undo())}
							photoAt={photoAt}
							onPhoto={showPhoto}
							onOpen={(card, from) => {
								if (wide) return setZoomed(true);
								setGrown(from?.getBoundingClientRect());
								setSheet(card);
							}}
							wide={wide}
							onRequestViewing={requestViewing}
							onGone={gone}
							onDragging={setDragging}
							onRefresh={() => void refresh()}
							onScan={scan}
						/>
					)}
					{tab === "likes" && (
						<Likes
							cards={liked}
							onOpen={setSheet}
							onExplore={() => setTab("explore")}
						/>
					)}
					{tab === "matches" && (
						<Matches
							matches={matches}
							onOpen={(match) => setSheet(match.card)}
							onExplore={() => setTab("explore")}
						/>
					)}
					{tab === "profile" && (
						<Profile
							digest={digest}
							near={
								deck.cards.find(({ home }) => home.position)
									?.home.position
							}
							onPlace={setPlace}
							onScan={scan}
						/>
					)}
					<NavBar tab={tab} matches={matches.length} onTab={setTab} />
				</div>
				{sheet && (
					<DetailsSheet
						card={match?.card ?? sheet}
						match={match}
						from={grown}
						at={photoAt(sheet.home.id)}
						onAt={(at) => showPhoto(sheet.home.id, at)}
						covered={zoomed}
						onZoom={() => setZoomed(true)}
						onClose={closeSheet}
						onRequestViewing={() => requestViewing(sheet)}
						onEnd={() => {
							closeSheet();
							source
								.vote(sheet, "pass")
								.catch(() =>
									warn(
										"That was not saved. Please try again.",
									),
								);
						}}
					/>
				)}
				{zoomed && looked && (
					<PhotoViewer
						photos={looked.photos}
						at={photoAt(looked.id)}
						onAt={(at) => showPhoto(looked.id, at)}
						onClose={() => setZoomed(false)}
					/>
				)}
				{fresh && (
					<MatchScreen
						match={fresh}
						others={news.length - 1}
						onOpen={() => {
							celebrate();
							setSheet(fresh.card);
						}}
						onClose={celebrate}
					/>
				)}
				{toast && (
					<p class="toast problem" aria-hidden="true">
						{toast}
					</p>
				)}
				<p class="sr-only" role="status">
					{notice}
				</p>
			</div>
		</PlaceContext.Provider>
	);
}
