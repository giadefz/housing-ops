import { describe, expect, it } from "vitest";
import { irelandPack } from "../src/countries/ie/pack.js";

describe("ireland pack", () => {
	it("maps Irish portal terms to universal layouts", () => {
		expect(irelandPack.mapLayout("Flat")).toBe("apartment");
		expect(irelandPack.mapLayout("Penthouse")).toBe("penthouse");
		expect(irelandPack.mapLayout("Castle")).toBe("other");
	});
	it("accepts Irish attributes and rejects the rest", () => {
		expect(() =>
			irelandPack.attributeSchema.parse({ ber: "A" }),
		).not.toThrow();
		expect(() => irelandPack.attributeSchema.parse({ ber: "Z" })).toThrow();
	});
	it("accepts every rating on the BER scale", () => {
		const scale = "A1 A2 A3 B1 B2 B3 C1 C2 C3 D1 D2 E1 E2 F G".split(" ");
		const rejected = scale.filter(
			(ber) => !irelandPack.attributeSchema.safeParse({ ber }).success,
		);
		expect(rejected).toEqual([]);
	});
});
