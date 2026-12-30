/** How a photo sits in its frame: magnified by `scale`, moved from the middle by `x` and `y` pixels. */
export interface View {
	scale: number;
	x: number;
	y: number;
}

export interface Size {
	width: number;
	height: number;
}

export const WHOLE: View = { scale: 1, x: 0, y: 0 };
const MOST = 5;

const between = (low: number, value: number, high: number): number =>
	Math.min(high, Math.max(low, value));

/** The size of a photo that is seen whole inside a frame. */
export function fitted(photo: Size, frame: Size): Size {
	const ratio = Math.min(
		frame.width / photo.width,
		frame.height / photo.height,
	);
	return { width: photo.width * ratio, height: photo.height * ratio };
}

/** Never smaller than whole, and never past its own edges. */
export function held(view: View, photo: Size, frame: Size): View {
	const scale = between(1, view.scale, MOST);
	const { width, height } = fitted(photo, frame);
	const spareX = Math.max(0, (width * scale - frame.width) / 2);
	const spareY = Math.max(0, (height * scale - frame.height) / 2);
	return {
		scale,
		x: between(-spareX, view.x, spareX),
		y: between(-spareY, view.y, spareY),
	};
}

/** Magnifies by `by` and keeps still what is under a point, measured from the middle of the frame. */
export function zoomed(
	view: View,
	by: number,
	point: { x: number; y: number },
): View {
	const scale = between(1, view.scale * by, MOST);
	const ratio = scale / view.scale;
	return {
		scale,
		x: point.x - (point.x - view.x) * ratio,
		y: point.y - (point.y - view.y) * ratio,
	};
}
