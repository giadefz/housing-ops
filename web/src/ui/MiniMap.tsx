import { useContext } from "preact/hooks";
import { mapPage } from "../model/map";
import type { Position } from "../model/types";
import { ExternalIcon } from "./Icons";
import { MapView } from "./MapView";
import { PlaceContext } from "./useTrip";

/** The streets around a home, with the home at the centre, and my place when it is near. */
export function MiniMap({
	position,
	title,
}: {
	position: Position;
	title: string;
}) {
	const place = useContext(PlaceContext);
	return (
		<section class="map" aria-label={`Map around ${title}`}>
			<MapView
				centre={position}
				pins={[
					{ at: position },
					...(place ? [{ at: place, mine: true }] : []),
				]}
			/>
			{!place && (
				<p class="hint">
					Set your place in the Profile tab to see how far every home
					is from it.
				</p>
			)}
			<a
				class="map-page"
				href={mapPage(position)}
				target="_blank"
				rel="noopener noreferrer"
			>
				Open the big map <ExternalIcon size={16} />
			</a>
		</section>
	);
}
