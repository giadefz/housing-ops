import { createContext } from "preact";
import { useContext, useEffect, useState } from "preact/hooks";
import { bikeUrl, kmBetween, readBikeTrip, type BikeTrip } from "../model/trip";
import type { Place, Position } from "../model/types";

/** The place every home is measured from, once I have set it in the profile. */
export const PlaceContext = createContext<Place | undefined>(undefined);

/** Who passes quickly from home to home asks for no road. */
const PAUSE_MS = 400;
const PATIENCE_MS = 10_000;

/** The roads already asked for, until the page closes. */
const asked = new Map<string, Promise<BikeTrip | undefined>>();

function bikeTrip(url: string): Promise<BikeTrip | undefined> {
	const known = asked.get(url);
	if (known) return known;
	const trip = fetch(url, {
		signal: AbortSignal.timeout(PATIENCE_MS),
		referrerPolicy: "origin",
	}).then(async (answer) => {
		if (!answer.ok) throw new Error(`The road answered ${answer.status}`);
		return readBikeTrip(await answer.json());
	});
	asked.set(url, trip);
	trip.catch(() => asked.delete(url));
	return trip;
}

/** From my place to a home: empty without a place, and without the bike until its road is known. */
export function useTrip(
	to: Position | undefined,
	withBike = true,
): { from?: Place; km?: number; bike?: BikeTrip } {
	const from = useContext(PlaceContext);
	const url = from && to && bikeUrl(from, to);
	const [found, setFound] = useState<{ url: string; bike?: BikeTrip }>();

	useEffect(() => {
		if (!url || !withBike) return;
		let left = false;
		const timer = setTimeout(
			() =>
				bikeTrip(url).then(
					(bike) => {
						if (!left) setFound({ url, bike });
					},
					() => {},
				),
			asked.has(url) ? 0 : PAUSE_MS,
		);
		return () => {
			left = true;
			clearTimeout(timer);
		};
	}, [url, withBike]);

	if (!from || !to) return {};
	return {
		from,
		km: kmBetween(from, to),
		bike: found?.url === url ? found?.bike : undefined,
	};
}
