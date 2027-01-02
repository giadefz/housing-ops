import type { CountryPack } from "./country-pack.js";
import type { Address, Attributes } from "./dwelling.js";

/** The hierarchy of area names to search for comparable sales, specific first. */
export function areaKeysOf(
	address: Address,
	attributes: Attributes,
	pack: CountryPack,
): string[] {
	const fromPack = pack.areas?.(address, attributes) ?? [];
	const names = [
		...fromPack,
		pack.area?.(address, attributes),
		address.locality,
		address.region,
	];
	const seen = new Set<string>();
	const keys: string[] = [];
	for (const name of names) {
		const trimmed = name?.trim();
		if (!trimmed) continue;
		const folded = trimmed.toLowerCase();
		if (seen.has(folded)) continue;
		seen.add(folded);
		keys.push(trimmed);
	}
	return keys;
}
