import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { placeLabel, priceLabel, titleOf } from "./model/format";
import type { Deck, DeckCard, Digest, ProfileDraft } from "./model/types";
import { DetailsSheet } from "./screens/DetailsSheet";
import { Explore, type Leaving } from "./screens/Explore";
import { NavBar, type Tab } from "./screens/NavBar";
import { Profile } from "./screens/Profile";
import { ProfileSetup } from "./screens/ProfileSetup";
import { ProfileMissingError, type HomeSource } from "./source/HomeSource";
import type { Action } from "./ui/HomeCard";
import { Logo } from "./ui/Logo";
import { useBackLayers } from "./ui/useBackLayers";
import { useKeptFocus } from "./ui/useKeptFocus";
import { useReducedMotion } from "./ui/useReducedMotion";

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
	const [tab, setTab] = useState<Tab>("explore");
	const [sheet, setSheet] = useState<DeckCard | null>(null);
	const [leaving, setLeaving] = useState<Leaving[]>([]);
	const [, setDragging] = useState(false);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState<string>();
	const [needsProfile, setNeedsProfile] = useState(false);
	const reducedMotion = useReducedMotion();
	useKeptFocus();

	const shown = useRef<Deck>(undefined);
	/** The card that must stay on top whatever arrives. */
	const pinned = useRef<string>(undefined);
	/** Homes with a vote on its way: a stale deck must not bring them back. */
	const inFlight = useRef(new Set<string>());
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
		void refresh();
		return source.subscribe(() => void refresh());
	}, [source, refresh]);

	const gone = useCallback((key: string) => {
		setLeaving((all) => all.filter((entry) => entry.key !== key));
	}, []);

	const vote = useCallback(
		async (action: Action) => {
			const current = shown.current;
			const top = current?.cards[0];
			if (!current || !top) return;
			const { id } = top.home;
			const next = current.cards[1];
			const key = newKey();
			inFlight.current.add(id);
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
				await source.vote(id, action);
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

	const requestViewing = useCallback(
		async (card: DeckCard) => {
			await source.requestViewing(card.home.id);
			setSheet({ ...card, viewingRequested: true });
			setNotice(`Viewing requested: ${titleOf(card.home)}.`);
			void refresh();
		},
		[source, refresh],
	);

	const createProfile = useCallback(
		async (input: ProfileDraft) => {
			await source.createProfile(input);
			setNeedsProfile(false);
			await refresh();
		},
		[source, refresh],
	);

	const closeSheet = useCallback(() => setSheet(null), []);
	useBackLayers(sheet ? 1 : 0, () => closeSheet());

	const header = (
		<header>
			<Logo size={34} />
			<h1>CasaMatch</h1>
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

	const modal = sheet !== null;

	return (
		<div class="app">
			<div class="shell" inert={modal}>
				{header}
				{tab === "explore" && (
					<Explore
						deck={deck}
						leaving={leaving}
						blocked={modal}
						onVote={vote}
						onPress={(action, at) =>
							guarded(at, () => void vote(action))
						}
						onDetails={setSheet}
						onGone={gone}
						onDragging={setDragging}
						onRefresh={() => void refresh()}
					/>
				)}
				{tab === "profile" && <Profile digest={digest} />}
				<NavBar tab={tab} onTab={setTab} />
			</div>
			{sheet && (
				<DetailsSheet
					card={sheet}
					onClose={closeSheet}
					onRequestViewing={() => requestViewing(sheet)}
				/>
			)}
			<p class="sr-only" role="status">
				{notice}
			</p>
		</div>
	);
}
