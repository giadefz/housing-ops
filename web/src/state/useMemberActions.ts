import { useCallback } from "preact/hooks";
import { play } from "../fx/play";
import { titleOf } from "../model/format";
import type { DeckCard, Place, ProfileDraft } from "../model/types";
import type { HomeSource } from "../source/HomeSource";
import type { Feed } from "./useFeed";
import type { Notices } from "./useNotices";
import type { OpenHome } from "./useOpenHome";

/** What a member asks the server for, besides voting. */
export function useMemberActions(
	source: HomeSource,
	{ refresh, setDigest, profileMade }: Feed,
	{ say }: Notices,
	{ viewingAsked }: OpenHome,
) {
	const requestViewing = useCallback(
		async (card: DeckCard) => {
			await source.requestViewing(card);
			play("save");
			viewingAsked(card);
			say(`Viewing requested: ${titleOf(card.home)}.`);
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
			profileMade();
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
			say(place ? "Your place is saved." : "Your place is removed.");
			// Overtakes a reading that began before and still has the old place.
			void refresh();
		},
		[source, refresh],
	);

	return { requestViewing, scan, createProfile, setPlace };
}
