import { expect, it } from "vitest";
import { eircodesOf } from "./eircode";

it.each<[string, [unknown, string, string], string[]]>([
	[
		"the provider's own",
		["d08xy12", "1 Main St, D02 X285", ""],
		["D08 XY12"],
	],
	[
		"one in the address",
		[undefined, "1 Main St, D6W XY00", ""],
		["D6W XY00"],
	],
	[
		"those of the description, once each",
		[undefined, "1 Main St", "At A65F4E2. Office: D02-X285. a65 f4e2"],
		["A65 F4E2", "D02 X285"],
	],
	[
		"nothing that only looks like one",
		[
			undefined,
			"Main St, D24",
			"D24 1200 sq ft, D24 area, B12 AB12, AD08 AB123",
		],
		[],
	],
])("finds %s", (_name, given, codes) => {
	expect(eircodesOf(...given)).toEqual(codes);
});
