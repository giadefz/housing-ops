import type { Digest, Place, Position, ScanResult } from "../model/types";
import {
	Install,
	Notifications,
	SignOut,
	Sounds,
	ThemeChoice,
} from "../ui/AppSettings";
import { PlacePicker } from "./PlacePicker";
import { NewHomes } from "./profile/NewHomes";
import { SearchFacts } from "./profile/SearchFacts";
import { Favourites, Numbers, Taste } from "./profile/Taste";

export function Profile({
	digest: { profile, stats },
	near,
	onPlace,
	onScan,
}: {
	digest: Digest;
	/** A home of the deck: where the map opens while there is no place. */
	near?: Position;
	onPlace: (place: Place | null) => Promise<void>;
	onScan: () => Promise<ScanResult>;
}) {
	return (
		<main class="page profile">
			<h2 tabIndex={-1}>Profile</h2>
			<Numbers {...stats} />
			<SearchFacts profile={profile} />
			<PlacePicker
				place={profile.place ?? undefined}
				near={near}
				country={profile.country}
				onSave={onPlace}
			/>
			<NewHomes onScan={onScan} />
			<Favourites offers={stats.starred} />
			<Taste {...stats} />
			<Install />
			<ThemeChoice />
			<Notifications />
			<Sounds />
			<SignOut />
		</main>
	);
}
