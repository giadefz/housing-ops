import type { RefObject } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { pixelOf, placeAt, tilesAround, ZOOM, type Tile } from "../model/map";
import type { Position } from "../model/types";
import { InfoIcon, MinusIcon, PinIcon, PlusIcon } from "./Icons";
import { tilePicture } from "./savedTiles";

/** How far an arrow key moves the map, in pixels. */
const STEP = 40;
const ARROWS: Record<string, { x: number; y: number }> = {
	ArrowLeft: { x: -STEP, y: 0 },
	ArrowRight: { x: STEP, y: 0 },
	ArrowUp: { x: 0, y: -STEP },
	ArrowDown: { x: 0, y: STEP },
};
/** A finger that moved less than this has tapped. */
const TAP = 6;

export interface Pin {
	at: Position;
	/** My place, not a home. */
	mine?: boolean;
}

/** A map with its pins. With `onMove` it can be dragged, tapped or moved with the arrows. */
export function MapView({
	centre,
	pins,
	start = ZOOM.start,
	onMove,
}: {
	centre: Position;
	pins: Pin[];
	/** The first zoom. */
	start?: number;
	onMove?: (centre: Position) => void;
}) {
	const frame = useRef<HTMLDivElement>(null);
	const box = useSize(frame);
	const [zoom, setZoom] = useState(start);

	const middle = pixelOf(centre, zoom);
	const placed = (at: Position) => {
		const { x, y } = pixelOf(at, zoom);
		return { left: `${x - middle.x}px`, top: `${y - middle.y}px` };
	};

	const drag = useMapDrag(frame, centre, zoom, box, onMove);

	return (
		<div
			class={onMove ? "map-frame moving" : "map-frame"}
			ref={frame}
			{...(onMove && {
				tabIndex: 0,
				role: "group",
				"aria-label": "Map: the arrow keys move it under the pin",
			})}
			{...drag}
			onKeyDown={(event) => {
				const by = ARROWS[event.key];
				if (!onMove || !by) return;
				event.preventDefault();
				onMove(placeAt(centre, zoom, by));
			}}
		>
			<div class="map-tiles" aria-hidden="true">
				{tilesAround(centre, zoom, box).map((tile) => (
					<TilePicture key={tile.src} {...tile} />
				))}
				{pins.map(({ at, mine }) => (
					<span
						key={mine ? "mine" : "home"}
						class={mine ? "pin mine" : "pin"}
						style={placed(at)}
					>
						<PinIcon size={40} />
					</span>
				))}
			</div>
			<MapZoom zoom={zoom} onZoom={setZoom} />
			<MapCredit />
		</div>
	);
}

interface Size {
	width: number;
	height: number;
}

/** How big an element is now, whatever resizes it. */
function useSize(element: RefObject<HTMLElement | null>): Size {
	const [size, setSize] = useState<Size>({ width: 0, height: 0 });
	useLayoutEffect(() => {
		const measure = () => {
			const { clientWidth: width, clientHeight: height } =
				element.current!;
			setSize({ width, height });
		};
		measure();
		const watcher = new ResizeObserver(measure);
		watcher.observe(element.current!);
		return () => watcher.disconnect();
	}, []);
	return size;
}

/** A finger drags the map; a tap brings that place to the middle. Nothing without `onMove`. */
function useMapDrag(
	frame: RefObject<HTMLElement | null>,
	centre: Position,
	zoom: number,
	box: Size,
	onMove?: (centre: Position) => void,
) {
	const drag = useRef<{
		id: number;
		x: number;
		y: number;
		from: Position;
		far: boolean;
	}>(undefined);

	const onPointerDown = (event: PointerEvent) => {
		if (!onMove || drag.current || event.button !== 0) return;
		if ((event.target as Element).closest("button, details")) return;
		frame.current!.setPointerCapture(event.pointerId);
		drag.current = {
			id: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			from: centre,
			far: false,
		};
	};
	const onPointerMove = (event: PointerEvent) => {
		const held = drag.current;
		if (held?.id !== event.pointerId) return;
		const by = { x: held.x - event.clientX, y: held.y - event.clientY };
		held.far ||= Math.hypot(by.x, by.y) >= TAP;
		if (held.far) onMove?.(placeAt(held.from, zoom, by));
	};
	const onPointerUp = (event: PointerEvent) => {
		const held = drag.current;
		if (held?.id !== event.pointerId) return;
		drag.current = undefined;
		if (held.far || event.type !== "pointerup") return;
		const { left, top } = frame.current!.getBoundingClientRect();
		onMove?.(
			placeAt(centre, zoom, {
				x: event.clientX - left - box.width / 2,
				y: event.clientY - top - box.height / 2,
			}),
		);
	};

	return {
		onPointerDown,
		onPointerMove,
		onPointerUp,
		onPointerCancel: onPointerUp,
	};
}

function MapZoom({
	zoom,
	onZoom,
}: {
	zoom: number;
	onZoom: (zoom: number) => void;
}) {
	return (
		<div class="map-zoom">
			<button
				type="button"
				aria-label="Zoom the map in"
				disabled={zoom === ZOOM.max}
				onClick={() => onZoom(zoom + 1)}
			>
				<PlusIcon size={20} />
			</button>
			<button
				type="button"
				aria-label="Zoom the map out"
				disabled={zoom === ZOOM.min}
				onClick={() => onZoom(zoom - 1)}
			>
				<MinusIcon size={20} />
			</button>
		</div>
	);
}

function MapCredit() {
	return (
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
