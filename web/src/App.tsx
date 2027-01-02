import { useMemo, useState } from "preact/hooks";
import type { DeckCard } from "./model/types";
import { DetailsSheet } from "./screens/DetailsSheet";
import { Explore } from "./screens/Explore";
import { Header } from "./screens/Header";
import { Likes } from "./screens/Likes";
import { Matches } from "./screens/Matches";
import { MatchScreen } from "./screens/MatchScreen";
import { NavBar, type Tab } from "./screens/NavBar";
import { Profile } from "./screens/Profile";
import { Welcome } from "./screens/Welcome";
import type { HomeSource } from "./source/HomeSource";
import { useFeed } from "./state/useFeed";
import { useLiked } from "./state/useLiked";
import { useMemberActions } from "./state/useMemberActions";
import { useNotices } from "./state/useNotices";
import { useOpenHome } from "./state/useOpenHome";
import { useUiExtensions } from "./state/useUiExtensions";
import { useVotes } from "./state/useVotes";
import { OfferActionsContext } from "./ui/OfferActions";
import { PhotoViewer } from "./ui/PhotoViewer";
import { useBackLayers } from "./ui/useBackLayers";
import { useKeptFocus } from "./ui/useKeptFocus";
import { useMatches } from "./ui/useMatches";
import { useReducedMotion, useWide } from "./ui/useMedia";
import { PlaceContext } from "./ui/useTrip";

/** Puts the state of the app and its screens together. What each does is in its own file. */
export function App({ source }: { source: HomeSource }) {
	const [tab, setTab] = useState<Tab>("explore");
	const [dragging, setDragging] = useState(false);
	const { matches, news, celebrate } = useMatches(source);
	const reducedMotion = useReducedMotion();
	const wide = useWide();
	useKeptFocus();

	const notices = useNotices();
	const home = useOpenHome();
	const feed = useFeed(source);
	const liked = useLiked(source, tab === "likes", feed.digest);
	const votes = useVotes(source, feed, notices, reducedMotion);
	const member = useMemberActions(source, feed, notices, home);

	const extensions = useUiExtensions(source);
	const offerActions = useMemo(
		() => ({ extensions, run: member.runUiAction }),
		[extensions, member.runUiAction],
	);

	const { deck, digest } = feed;
	const { sheet, zoomed, setZoomed, photoAt, showPhoto } = home;
	// The match screen waits until no finger is on a card.
	const fresh = dragging || zoomed ? undefined : news[0];
	// Bottom to top: the phone's "back" closes from the top.
	const layers = [
		sheet && home.close,
		zoomed && (() => setZoomed(false)),
		fresh && celebrate,
	].filter((close) => !!close);
	useBackLayers(layers.length, (keep) =>
		layers.slice(keep).forEach((close) => close()),
	);

	/** The home to vote on. */
	const top = deck?.cards[0]?.home;
	const header = (
		<Header
			home={tab === "explore" ? top : undefined}
			at={top && photoAt(top.id)}
		/>
	);
	const refresh = () => void feed.refresh();

	if (feed.needsProfile || !deck || !digest)
		return (
			<Welcome
				header={header}
				needsProfile={feed.needsProfile}
				error={feed.error}
				notice={notices.notice}
				onCreate={member.createProfile}
				onRetry={refresh}
			/>
		);

	const modal = layers.length > 0;
	const match = matches.find(({ card }) => card.home.id === sheet?.home.id);
	const looked = sheet?.home ?? top;
	const explore = () => setTab("explore");
	const endMatch = (card: DeckCard) => {
		home.close();
		source
			.vote(card, "pass")
			.catch(() => notices.warn("That was not saved. Please try again."));
	};

	return (
		<PlaceContext.Provider value={digest.profile.place ?? undefined}>
			<OfferActionsContext.Provider value={offerActions}>
				<div class="app">
					<div class="shell" inert={modal}>
						{header}
						{tab === "explore" && (
							<Explore
								deck={deck}
								votes={votes}
								blocked={modal}
								photoAt={photoAt}
								onPhoto={showPhoto}
								onZoom={() => setZoomed(true)}
								wide={wide}
								onRequestViewing={member.requestViewing}
								onDragging={setDragging}
								onRefresh={refresh}
								onScan={member.scan}
							/>
						)}
						{tab === "likes" && (
							<Likes
								cards={liked}
								onOpen={home.open}
								onExplore={explore}
							/>
						)}
						{tab === "matches" && (
							<Matches
								matches={matches}
								onOpen={(match) => home.open(match.card)}
								onExplore={explore}
							/>
						)}
						{tab === "profile" && (
							<Profile
								digest={digest}
								near={
									deck.cards.find(({ home }) => home.position)
										?.home.position
								}
								onPlace={member.setPlace}
								onScan={member.scan}
							/>
						)}
						<NavBar
							tab={tab}
							matches={matches.length}
							onTab={setTab}
						/>
					</div>
					{sheet && (
						<DetailsSheet
							card={match?.card ?? sheet}
							match={match}
							at={photoAt(sheet.home.id)}
							onAt={(at) => showPhoto(sheet.home.id, at)}
							covered={zoomed}
							onZoom={() => setZoomed(true)}
							onClose={home.close}
							onRequestViewing={() =>
								member.requestViewing(sheet)
							}
							onEnd={() => endMatch(sheet)}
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
								home.open(fresh.card);
							}}
							onClose={celebrate}
						/>
					)}
					{notices.toast && (
						<p class="toast problem" aria-hidden="true">
							{notices.toast}
						</p>
					)}
					<p class="sr-only" role="status">
						{notices.notice}
					</p>
				</div>
			</OfferActionsContext.Provider>
		</PlaceContext.Provider>
	);
}
