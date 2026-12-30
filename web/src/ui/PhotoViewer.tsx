import { useEffect, useRef, useState } from "preact/hooks";
import type { Photo } from "../model/types";
import { Dialog } from "./Dialog";
import { ChevronIcon, CloseIcon, MinusIcon, PlusIcon } from "./Icons";
import { Picture } from "./Picture";
import { WHOLE, held, zoomed, type View } from "./zoom";

const STEP = 1.6;
/** What a double tap goes to, and back from. */
const CLOSE_UP = 2.5;
const DOUBLE_TAP = 300;
/** Pixels that turn the page, or close it when they go down. */
const TURN = 60;
const DROP = 110;

type Point = { x: number; y: number };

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
	const [view, setView] = useState<View>(WHOLE);
	/** A finger moves the photo at once; a button makes it glide. */
	const [holding, setHolding] = useState(false);
	const fingers = useRef(new Map<number, Point>());
	const start = useRef<Point>({ x: 0, y: 0 });
	const lastTap = useRef({ at: 0, x: 0, y: 0 });
	/** A second finger has come down: lifting them is neither a tap nor a turn. */
	const pinched = useRef(false);

	useEffect(() => setView(WHOLE), [at]);

	const settle = (next: View): View => {
		const box = stage.current!;
		const image = box.querySelector("img")!;
		if (!image.naturalWidth) return WHOLE;
		return held(
			next,
			{ width: image.naturalWidth, height: image.naturalHeight },
			{ width: box.clientWidth, height: box.clientHeight },
		);
	};
	const fromMiddle = ({ x, y }: Point): Point => {
		const box = stage.current!.getBoundingClientRect();
		return {
			x: x - box.left - box.width / 2,
			y: y - box.top - box.height / 2,
		};
	};
	const zoom = (by: number, point: Point = { x: 0, y: 0 }) =>
		setView((now) => settle(zoomed(now, by, point)));
	const turn = (by: number) => {
		if (photos[at + by]) onAt(at + by);
	};

	// Not passive: the wheel magnifies the photo and never the page.
	useEffect(() => {
		const box = stage.current!;
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			zoom(
				Math.exp(-event.deltaY * 0.0022),
				fromMiddle({ x: event.clientX, y: event.clientY }),
			);
		};
		box.addEventListener("wheel", onWheel, { passive: false });
		return () => box.removeEventListener("wheel", onWheel);
	}, []);

	const down = (event: PointerEvent) => {
		stage.current!.setPointerCapture(event.pointerId);
		const point = { x: event.clientX, y: event.clientY };
		if (fingers.current.size === 0) {
			start.current = point;
			pinched.current = false;
		} else pinched.current = true;
		fingers.current.set(event.pointerId, point);
		setHolding(true);
	};

	const move = (event: PointerEvent) => {
		const before = fingers.current.get(event.pointerId);
		if (!before) return;
		const now = { x: event.clientX, y: event.clientY };
		const [other] = [...fingers.current]
			.filter(([id]) => id !== event.pointerId)
			.map(([, point]) => point);
		fingers.current.set(event.pointerId, now);
		if (other) {
			const apart = (a: Point) =>
				Math.max(1, Math.hypot(a.x - other.x, a.y - other.y));
			zoom(
				apart(now) / apart(before),
				fromMiddle({
					x: (now.x + other.x) / 2,
					y: (now.y + other.y) / 2,
				}),
			);
			return;
		}
		setView((old) =>
			old.scale > 1
				? settle({
						...old,
						x: old.x + now.x - before.x,
						y: old.y + now.y - before.y,
					})
				: old,
		);
	};

	const up = (event: PointerEvent) => {
		if (!fingers.current.delete(event.pointerId)) return;
		if (fingers.current.size > 0) return;
		setHolding(false);
		if (pinched.current || event.type === "pointercancel") return;
		const dx = event.clientX - start.current.x;
		const dy = event.clientY - start.current.y;
		if (Math.hypot(dx, dy) < 8) {
			const { at: then, x, y } = lastTap.current;
			const twice =
				event.timeStamp - then < DOUBLE_TAP &&
				Math.hypot(event.clientX - x, event.clientY - y) < 40;
			lastTap.current = {
				at: twice ? 0 : event.timeStamp,
				x: event.clientX,
				y: event.clientY,
			};
			if (!twice) return;
			if (view.scale > 1) setView(WHOLE);
			else
				zoom(
					CLOSE_UP,
					fromMiddle({ x: event.clientX, y: event.clientY }),
				);
		} else if (view.scale === 1) {
			if (Math.abs(dx) > TURN && Math.abs(dx) > Math.abs(dy))
				turn(dx < 0 ? 1 : -1);
			else if (dy > DROP) onClose();
		}
	};

	const onKey = (event: KeyboardEvent) => {
		const actions: Record<string, () => void> = {
			ArrowLeft: () => turn(-1),
			ArrowRight: () => turn(1),
			"+": () => zoom(STEP),
			"=": () => zoom(STEP),
			"-": () => zoom(1 / STEP),
			"0": () => setView(WHOLE),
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
				onPointerDown={down}
				onPointerMove={move}
				onPointerUp={up}
				onPointerCancel={up}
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
				<>
					<button
						type="button"
						class="turn left"
						aria-label="Previous photo"
						disabled={at === 0}
						onClick={() => turn(-1)}
					>
						<ChevronIcon back />
					</button>
					<button
						type="button"
						class="turn right"
						aria-label="Next photo"
						disabled={at === photos.length - 1}
						onClick={() => turn(1)}
					>
						<ChevronIcon />
					</button>
				</>
			)}
			<div class="viewer-zoom" role="group" aria-label="Zoom">
				<button
					type="button"
					aria-label="Zoom out"
					disabled={view.scale === 1}
					onClick={() => zoom(1 / STEP)}
				>
					<MinusIcon />
				</button>
				<span>{Math.round(view.scale * 100)}%</span>
				<button
					type="button"
					aria-label="Zoom in"
					onClick={() => zoom(STEP)}
				>
					<PlusIcon />
				</button>
			</div>
		</Dialog>
	);
}
