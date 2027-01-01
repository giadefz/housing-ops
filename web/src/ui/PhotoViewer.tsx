import { useRef } from "preact/hooks";
import type { Photo } from "../model/types";
import { Dialog } from "./Dialog";
import { ChevronIcon, CloseIcon, MinusIcon, PlusIcon } from "./Icons";
import { Picture } from "./Picture";
import { usePhotoGestures } from "./usePhotoGestures";

const STEP = 1.6;

/**
 * A photo as big as the screen. Pinch, wheel, double tap or the buttons magnify it; one finger
 * moves it, or turns to the next one when it is seen whole.
 */
export function PhotoViewer({
	photos,
	at,
	onAt,
	onClose,
}: {
	photos: Photo[];
	at: number;
	onAt: (at: number) => void;
	onClose: () => void;
}) {
	const stage = useRef<HTMLDivElement>(null);
	const turn = (by: number) => {
		if (photos[at + by]) onAt(at + by);
	};
	const { view, holding, zoom, whole, fingers } = usePhotoGestures(
		stage,
		at,
		{ onTurn: turn, onClose },
	);

	const onKey = (event: KeyboardEvent) => {
		const actions: Record<string, () => void> = {
			ArrowLeft: () => turn(-1),
			ArrowRight: () => turn(1),
			"+": () => zoom(STEP),
			"=": () => zoom(STEP),
			"-": () => zoom(1 / STEP),
			"0": whole,
		};
		const action = actions[event.key];
		if (!action || event.ctrlKey || event.metaKey) return;
		event.preventDefault();
		action();
	};

	return (
		<Dialog
			label={`Photo ${at + 1} of ${photos.length}`}
			className="viewer"
			onClose={onClose}
			onKeyDown={onKey}
		>
			<div
				ref={stage}
				class={
					view.scale > 1 ? "viewer-stage close-up" : "viewer-stage"
				}
				{...fingers}
			>
				<div
					class={holding ? "viewer-photo held" : "viewer-photo"}
					style={{
						transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
					}}
				>
					<Picture key={at} photo={photos[at]!} />
				</div>
			</div>
			<span class="count">
				{at + 1} / {photos.length}
			</span>
			<button
				type="button"
				class="turn shut"
				aria-label="Close the photo"
				onClick={onClose}
			>
				<CloseIcon />
			</button>
			{photos.length > 1 && (
				<TurnButtons at={at} count={photos.length} onTurn={turn} />
			)}
			<ZoomButtons scale={view.scale} onZoom={zoom} />
		</Dialog>
	);
}

function TurnButtons({
	at,
	count,
	onTurn,
}: {
	at: number;
	count: number;
	onTurn: (by: number) => void;
}) {
	return (
		<>
			<button
				type="button"
				class="turn left"
				aria-label="Previous photo"
				disabled={at === 0}
				onClick={() => onTurn(-1)}
			>
				<ChevronIcon back />
			</button>
			<button
				type="button"
				class="turn right"
				aria-label="Next photo"
				disabled={at === count - 1}
				onClick={() => onTurn(1)}
			>
				<ChevronIcon />
			</button>
		</>
	);
}

function ZoomButtons({
	scale,
	onZoom,
}: {
	scale: number;
	onZoom: (by: number) => void;
}) {
	return (
		<div class="viewer-zoom" role="group" aria-label="Zoom">
			<button
				type="button"
				aria-label="Zoom out"
				disabled={scale === 1}
				onClick={() => onZoom(1 / STEP)}
			>
				<MinusIcon />
			</button>
			<span>{Math.round(scale * 100)}%</span>
			<button
				type="button"
				aria-label="Zoom in"
				onClick={() => onZoom(STEP)}
			>
				<PlusIcon />
			</button>
		</div>
	);
}
