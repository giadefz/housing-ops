import { z } from "zod";
import {
	LAYOUT_TYPES,
	type Address,
	type Attributes,
	type Dwelling,
	type Rooms,
	type Size,
} from "../../../../core/domain/dwelling.js";
import {
	CorruptRecordError,
	parseEnum,
	parseJson,
	requireJson,
	recordId,
} from "./record.js";

/** Dwelling record DTO. JSON columns are text, absent values are null. */
export const DwellingRecordSchema = z.object({
	id: z.string(),
	address_key: z.string(),
	address: z.string(),
	size: z.string().nullable(),
	rooms: z.string().nullable(),
	layout: z.string(),
	year_built: z.number().nullable(),
	floor: z.number().nullable(),
	floors_total: z.number().nullable(),
	attributes: z.string(),
});

export type DwellingRecord = z.infer<typeof DwellingRecordSchema>;

export function toDwellingRecord(dwelling: Dwelling): DwellingRecord {
	return {
		id: dwelling.id,
		address_key: dwelling.addressKey,
		address: JSON.stringify(dwelling.address),
		size:
			dwelling.size === undefined ? null : JSON.stringify(dwelling.size),
		rooms:
			dwelling.rooms === undefined
				? null
				: JSON.stringify(dwelling.rooms),
		layout: dwelling.layout,
		year_built: dwelling.yearBuilt ?? null,
		floor: dwelling.floor ?? null,
		floors_total: dwelling.floorsTotal ?? null,
		attributes: JSON.stringify(dwelling.attributes),
	};
}

export function toDwelling(record: unknown): Dwelling {
	const parsed = DwellingRecordSchema.safeParse(record);
	if (!parsed.success)
		throw new CorruptRecordError(
			"dwellings",
			recordId(record),
			parsed.error.message,
		);
	const valid = parsed.data;
	return {
		id: valid.id,
		addressKey: valid.address_key,
		address: requireJson<Address>(
			"dwellings",
			valid.id,
			"address",
			valid.address,
		),
		size: parseJson<Size>("dwellings", valid.id, "size", valid.size),
		rooms: parseJson<Rooms>("dwellings", valid.id, "rooms", valid.rooms),
		layout: parseEnum(
			"dwellings",
			valid.id,
			"layout",
			valid.layout,
			LAYOUT_TYPES,
		),
		yearBuilt: valid.year_built ?? undefined,
		floor: valid.floor ?? undefined,
		floorsTotal: valid.floors_total ?? undefined,
		attributes: requireJson<Attributes>(
			"dwellings",
			valid.id,
			"attributes",
			valid.attributes,
		),
	};
}
