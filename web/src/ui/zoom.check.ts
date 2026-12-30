import { describe, expect, it } from "vitest";
import { WHOLE, held, zoomed } from "./zoom";

const photo = { width: 720, height: 480 };
const frame = { width: 360, height: 640 };

describe("zoom", () => {
	it("keeps still what is under the finger", () => {
		// The point 100 px right of the middle shows the same spot before and after.
		const view = zoomed(WHOLE, 2, { x: 100, y: 0 });
		expect(view).toEqual({ scale: 2, x: -100, y: 0 });
	});

	it("stops at the edges of the photo, and at whole", () => {
		// Whole, it is 360x240: at 2x there are 180 px to spare at each side and none above.
		expect(held({ scale: 2, x: 500, y: 90 }, photo, frame)).toEqual({
			scale: 2,
			x: 180,
			y: 0,
		});
		expect(held({ scale: 0.4, x: 30, y: 30 }, photo, frame)).toEqual(WHOLE);
	});
});
