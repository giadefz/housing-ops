import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { mapPage, tilesAround, ZOOM, type Tile } from "../model/map";
import type { Home } from "../model/types";
import { ExternalIcon, InfoIcon, MinusIcon, PinIcon, PlusIcon } from "./Icons";
import { tilePicture } from "./savedTiles";

/** The streets around a home, with the home at the centre. */
export function MiniMap({
	position,
	title,
}: {
	position: NonNullable<Home["position"]>;
	title: string;
}) {
	const frame = useRef<HTMLDivElement>(null);
	const [box, setBox] = useState({ width: 0, height: 0 });
	const [zoom, setZoom] = useState(ZOOM.start);

	useLayoutEffect(() => {
		const measure = () => {
			const { clientWidth: width, clientHeight: height } = frame.current!;
			setBox({ width, height });
		};
		measure();
		const watcher = new ResizeObserver(measure);
		watcher.observe(frame.current!);
		return () => watcher.disconnect();
	}, []);

	return (
		<section class="map" aria-label={`Map around ${title}`}>
			<div class="map-frame" ref={frame}>
				<div class="map-tiles" aria-hidden="true">
					{tilesAround(position, zoom, box).map((tile) => (
						<TilePicture key={tile.src} {...tile} />
					))}
					<PinIcon size={40} />
				</div>
				<div class="map-zoom">
					<button
						type="button"
						aria-label="Zoom the map in"
						disabled={zoom === ZOOM.max}
						onClick={() => setZoom(zoom + 1)}
					>
						<PlusIcon size={20} />
					</button>
					<button
						type="button"
						aria-label="Zoom the map out"
						disabled={zoom === ZOOM.min}
						onClick={() => setZoom(zoom - 1)}
					>
						<MinusIcon size={20} />
					</button>
				</div>
				<details class="map-credit">
					<summary aria-label="About this map">
						<InfoIcon size={18} />
					</summary>
					<a
						href="https://www.openstreetmap.org/copyright"
						target="_blank"
						rel="noopener noreferrer"
					>
						© OpenStreetMap contributors
					</a>
				</details>
			</div>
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

/** One piece of the map. Until it is here, or if it never comes, its place stays grey. */
function TilePicture({ src, left, top }: Tile) {
	const [shown, setShown] = useState<string>();

	useEffect(() => {
		const leaving = new AbortController();
		let url: string | undefined;
		tilePicture(src, leaving.signal).then(
			(picture) => {
				if (leaving.signal.aborted) return;
				url = URL.createObjectURL(picture);
				setShown(url);
			},
			() => {},
		);
		return () => {
			leaving.abort();
			if (url) URL.revokeObjectURL(url);
		};
	}, [src]);

	return shown ? (
		<img
			src={shown}
			alt=""
			draggable={false}
			style={{ left: `${left}px`, top: `${top}px` }}
		/>
	) : null;
}
