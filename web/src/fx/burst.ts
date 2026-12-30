/** Hearts, houses and paper that fly out of a point and fall. */
type Shape = "heart" | "house" | "paper";

interface Bit {
	shape: Shape;
	colour: string;
	x: number;
	y: number;
	vx: number;
	vy: number;
	turn: number;
	spin: number;
	size: number;
	/** Seconds left. */
	life: number;
}

const COLOURS = ["#e5484d", "#ff8a8e", "#f3b33a", "#10b981", "#ffffff"];
/** On an old phone more than these would slow the page down. */
const MOST = 260;
const FALL = 900;

const PATHS: Record<Exclude<Shape, "paper">, string> = {
	heart: "M0 .9C-1.5-.2-1-1-.5-1-.2-1 0-.8 0-.6 0-.8 .2-1 .5-1 1-1 1.5-.2 0 .9Z",
	house: "M0-1 1-.1H.7V.9H-.7V-.1H-1Z",
};

let bits: Bit[] = [];
let stop: (() => void) | undefined;

/**
 * Throws `count` pieces from a point of the window. `up` is how strongly they rise, in pixels a
 * second; a negative one lets them rain. Nothing at all for who asked for less movement.
 */
export function burst(
	x: number,
	y: number,
	{
		count = 24,
		up = 520,
		wide = 420,
		shapes = ["heart", "paper", "house"],
	}: { count?: number; up?: number; wide?: number; shapes?: Shape[] } = {},
): void {
	if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
	const any = (from: number, to: number) =>
		from + Math.random() * (to - from);
	const room = Math.max(0, MOST - bits.length);
	for (let i = 0; i < Math.min(count, room); i++) {
		const shape = shapes[i % shapes.length]!;
		bits.push({
			shape,
			colour:
				shape === "heart"
					? COLOURS[i % 2]!
					: COLOURS[(i * 7) % COLOURS.length]!,
			x,
			y,
			vx: any(-wide, wide),
			vy: -any(up * 0.45, up * 1.25),
			turn: any(-0.6, 0.6),
			spin: any(-4, 4),
			size: shape === "paper" ? any(4, 7) : any(7, 13),
			life: any(1.3, 2.4),
		});
	}
	stop ??= run();
}

/** One canvas over everything, for as long as something flies. */
function run(): () => void {
	const canvas = document.createElement("canvas");
	canvas.setAttribute("aria-hidden", "true");
	canvas.style.cssText =
		"position:fixed;inset:0;width:100%;height:100%;z-index:99;pointer-events:none";
	document.body.append(canvas);
	const pen = canvas.getContext("2d")!;
	const scale = Math.min(devicePixelRatio, 2);
	canvas.width = innerWidth * scale;
	canvas.height = innerHeight * scale;
	const paths = {
		heart: new Path2D(PATHS.heart),
		house: new Path2D(PATHS.house),
	};
	let last = performance.now();
	let frame = requestAnimationFrame(draw);

	function draw(now: number) {
		// After a pause of the page they go on from where they were.
		const step = Math.min(0.04, (now - last) / 1000);
		last = now;
		pen.setTransform(1, 0, 0, 1, 0, 0);
		pen.clearRect(0, 0, canvas.width, canvas.height);
		for (const bit of bits) {
			bit.life -= step;
			bit.vy += FALL * step;
			bit.vx *= 1 - 1.4 * step;
			bit.vy *= 1 - 0.9 * step;
			bit.x += bit.vx * step;
			bit.y += bit.vy * step;
			bit.turn += bit.spin * step;
			const cos = Math.cos(bit.turn) * bit.size * scale;
			const sin = Math.sin(bit.turn) * bit.size * scale;
			pen.setTransform(cos, sin, -sin, cos, bit.x * scale, bit.y * scale);
			pen.globalAlpha = Math.max(0, Math.min(1, bit.life * 2));
			pen.fillStyle = bit.colour;
			if (bit.shape === "paper")
				pen.fillRect(
					-0.6,
					-1,
					1.2,
					2 * Math.abs(Math.cos(bit.life * 7)),
				);
			else pen.fill(paths[bit.shape]);
		}
		bits = bits.filter((bit) => bit.life > 0 && bit.y < innerHeight + 40);
		if (bits.length) frame = requestAnimationFrame(draw);
		else stop?.();
	}

	return () => {
		cancelAnimationFrame(frame);
		canvas.remove();
		bits = [];
		stop = undefined;
	};
}

/** Takes away what is still flying: it belongs to a page that has closed. */
export const clear = (): void => stop?.();

/** From the middle of something on the page. */
export function burstFrom(
	element: Element | null | undefined,
	options?: Parameters<typeof burst>[2],
): void {
	const box = element?.getBoundingClientRect();
	if (box) burst(box.left + box.width / 2, box.top + box.height / 2, options);
}
