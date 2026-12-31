/** How far a home is from my point, and how long the way takes by bike. */

import type { Position } from "./types";

export interface BikeTrip {
	km: number;
	minutes: number;
}

const EARTH_KM = 6371;
/** Farther than this from any road the server answers for another place. */
const OFF_ROAD_M = 1000;

/** In a straight line. */
export function kmBetween(a: Position, b: Position): number {
	const rad = (degrees: number) => (degrees * Math.PI) / 180;
	const h =
		Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
		Math.cos(rad(a.lat)) *
			Math.cos(rad(b.lat)) *
			Math.sin(rad(b.lng - a.lng) / 2) ** 2;
	return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const bikeUrl = (from: Position, to: Position) =>
	`https://routing.openstreetmap.de/routed-bike/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=false`;

/** The trip in the server's answer, or nothing when it found no real one. */
export function readBikeTrip(answer: unknown): BikeTrip | undefined {
	const { code, routes, waypoints } = (answer ?? {}) as {
		code?: string;
		routes?: { distance?: number; duration?: number }[];
		waypoints?: { distance?: number }[];
	};
	const { distance, duration } = routes?.[0] ?? {};
	if (
		code !== "Ok" ||
		!Number.isFinite(distance) ||
		!Number.isFinite(duration)
	)
		return undefined;
	if (
		waypoints?.length !== 2 ||
		!waypoints.every((place) => place.distance! <= OFF_ROAD_M)
	)
		return undefined;
	return {
		km: distance! / 1000,
		minutes: Math.max(1, Math.round(duration! / 60)),
	};
}

/** "3.2 km", "24 km". */
export const kmLabel = (km: number) =>
	`${km < 9.95 ? km.toFixed(1) : Math.round(km)} km`;

/** "18 min by bike", "1 h 5 min by bike". */
export function bikeLabel({ minutes }: BikeTrip): string {
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return `${[hours && `${hours} h`, rest && `${rest} min`]
		.filter(Boolean)
		.join(" ")} by bike`;
}
