import { bikeLabel, kmLabel } from "../model/trip";
import type { Position } from "../model/types";
import { useTrip } from "./useTrip";

/** "3.2 km from Heuston Station • 18 min by bike (4.1 km)", or nothing without a place. */
export function TripLine({ to }: { to: Position | undefined }) {
	const { from, km, bike } = useTrip(to);
	if (km === undefined) return null;
	return (
		<p class="trip">
			{kmLabel(km)} from {from?.name ?? "your place"}
			{bike && ` • ${bikeLabel(bike)} (${kmLabel(bike.km)})`}
		</p>
	);
}
