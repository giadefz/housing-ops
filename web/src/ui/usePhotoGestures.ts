import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { WHOLE, held, zoomed, type View } from "./zoom";

/** What a double tap goes to, and back from. */
const CLOSE_UP = 2.5;
const DOUBLE_TAP = 300;
/** Two taps further apart than this are not a double one. */
const SAME_SPOT = 40;
/** A finger that moved less than this has tapped. */
const TAP = 8;
/** Pixels that turn the page, or close it when they go down. */
const TURN = 60;
const DROP = 110;
const WHEEL_SPEED = 0.0022;

type Point = { x: number; y: number };

const pointOf = (event: MouseEvent): Point => ({
	x: event.clientX,
	y: event.clientY,
});

/** One finger moves the photo, or turns it when it is seen whole. Two fingers or the wheel magnify it. */
export function usePhotoGestures(
	stage: RefObject<HTMLDivElement | null>,
	at: number,
	{ onTurn, onClose }: { onTurn: (by: number) => void; onClose: () => void },
) {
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
	const whole = () => setView(WHOLE);

	// Not passive: the wheel magnifies the photo and never the page.
	useEffect(() => {
		const box = stage.current!;
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			zoom(
				Math.exp(-event.deltaY * WHEEL_SPEED),
				fromMiddle(pointOf(event)),
			);
		};
		box.addEventListener("wheel", onWheel, { passive: false });
		return () => box.removeEventListener("wheel", onWheel);
	}, []);

	const pinch = (before: Point, now: Point, other: Point) => {
		const apart = (a: Point) =>
			Math.max(1, Math.hypot(a.x - other.x, a.y - other.y));
		const between = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 };
		zoom(apart(now) / apart(before), fromMiddle(between));
	};
	const pan = (before: Point, now: Point) =>
		setView((old) =>
			old.scale > 1
				? settle({
						...old,
						x: old.x + now.x - before.x,
						y: old.y + now.y - before.y,
					})
				: old,
		);
	const tap = (event: PointerEvent) => {
		const point = pointOf(event);
		const { at: then, x, y } = lastTap.current;
		const twice =
			event.timeStamp - then < DOUBLE_TAP &&
			Math.hypot(point.x - x, point.y - y) < SAME_SPOT;
		lastTap.current = { at: twice ? 0 : event.timeStamp, ...point };
		if (!twice) return;
		if (view.scale > 1) whole();
		else zoom(CLOSE_UP, fromMiddle(point));
	};
	const flick = (dx: number, dy: number) => {
		if (view.scale !== 1) return;
		if (Math.abs(dx) > TURN && Math.abs(dx) > Math.abs(dy))
			onTurn(dx < 0 ? 1 : -1);
		else if (dy > DROP) onClose();
	};

	const onPointerDown = (event: PointerEvent) => {
		stage.current!.setPointerCapture(event.pointerId);
		const point = pointOf(event);
		if (fingers.current.size === 0) {
			start.current = point;
			pinched.current = false;
		} else pinched.current = true;
		fingers.current.set(event.pointerId, point);
		setHolding(true);
	};
	const onPointerMove = (event: PointerEvent) => {
		const before = fingers.current.get(event.pointerId);
		if (!before) return;
		const now = pointOf(event);
		const [other] = [...fingers.current]
			.filter(([id]) => id !== event.pointerId)
			.map(([, point]) => point);
		fingers.current.set(event.pointerId, now);
		if (other) pinch(before, now, other);
		else pan(before, now);
	};
	const onPointerUp = (event: PointerEvent) => {
		if (!fingers.current.delete(event.pointerId)) return;
		if (fingers.current.size > 0) return;
		setHolding(false);
		if (pinched.current || event.type === "pointercancel") return;
		const dx = event.clientX - start.current.x;
		const dy = event.clientY - start.current.y;
		if (Math.hypot(dx, dy) < TAP) tap(event);
		else flick(dx, dy);
	};

	return {
		view,
		holding,
		zoom,
		whole,
		fingers: {
			onPointerDown,
			onPointerMove,
			onPointerUp,
			onPointerCancel: onPointerUp,
		},
	};
}
