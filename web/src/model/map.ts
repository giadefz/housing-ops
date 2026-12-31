/** The arithmetic of a map made of square pictures ("tiles"), in Web Mercator. */

import type { Position } from "./types";

/** The side of a tile, in pixels. */
export const TILE = 256;
/** From a whole town to a single street. */
export const ZOOM = { start: 15, min: 11, max: 18 };

/** A picture of the map, and where its corner goes, counted from the centre. */
export interface Tile {
	src: string;
	left: number;
	top: number;
}

/** Where a place falls on the picture of the whole world, in pixels. */
export function pixelOf({ lat, lng }: Position, zoom: number) {
	const across = TILE * 2 ** zoom;
	const angle = (lat * Math.PI) / 180;
	return {
		x: ((lng + 180) / 360) * across,
		y: ((1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2) * across,
	};
}

/** The place this many pixels to the right of another and below it. */
export function placeAt(
	from: Position,
	zoom: number,
	by: { x: number; y: number },
): Position {
	const across = TILE * 2 ** zoom;
	const { x, y } = pixelOf(from, zoom);
	const down = Math.min(1, Math.max(0, (y + by.y) / across));
	const right = ((((x + by.x) / across) % 1) + 1) % 1;
	return {
		lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * down))) * 180) / Math.PI,
		lng: right * 360 - 180,
	};
}

/** The tiles that cover a box of this size with a place at its centre. */
export function tilesAround(
	centre: Position,
	zoom: number,
	box: { width: number; height: number },
): Tile[] {
	const across = 2 ** zoom;
	const pixel = pixelOf(centre, zoom);
	const x = pixel.x / TILE;
	const y = pixel.y / TILE;
	const reach = {
		x: box.width / 2 / TILE,
		y: box.height / 2 / TILE,
	};
	const tiles: Tile[] = [];
	for (let row = Math.floor(y - reach.y); row < y + reach.y; row++) {
		if (row < 0 || row >= across) continue;
		for (let col = Math.floor(x - reach.x); col < x + reach.x; col++) {
			// East of the last column the world starts again.
			const turned = ((col % across) + across) % across;
			tiles.push({
				src: `https://tile.openstreetmap.org/${zoom}/${turned}/${row}.png`,
				left: Math.round((col - x) * TILE),
				top: Math.round((row - y) * TILE),
			});
		}
	}
	return tiles;
}

/** The page of the big map, with the home marked. */
export const mapPage = ({ lat, lng }: Position) =>
	`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
