import { z } from "zod";
import {
	LAYOUT_TYPES,
	type Attributes,
	type Rooms,
	type Size,
	type SizeUnit,
} from "../../../../core/domain/dwelling.js";
import {
	MARKETS,
	PRICE_PERIODS,
	type Price,
} from "../../../../core/domain/offer.js";
import type { SaleRecord } from "../../../../core/domain/sale.js";
import {
	CorruptRecordError,
	parseEnum,
	parseJson,
	recordId,
	requireJson,
} from "./record.js";

/** Sale row DTO. JSON columns are text, absent values are null. */
export const SaleRowSchema = z.object({
	id: z.string(),
	source: z.string(),
	source_id: z.string(),
	market: z.string(),
	price_amount: z.coerce.number(),
	price_currency: z.string(),
	price_period: z.string(),
	sold_at: z.string(),
	asking_price: z.coerce.number().nullable(),
	address_key: z.string(),
	size_value: z.coerce.number().nullable(),
	size_unit: z.string().nullable(),
	layout: z.string(),
	rooms: z.string().nullable(),
	attributes: z.string(),
	fetched_at: z.string(),
});

export type SaleRow = z.infer<typeof SaleRowSchema>;

/** The columns of a sale row in insert/update order. */
export const SALE_COLUMNS = [
	"id",
	"source",
	"source_id",
	"market",
	"price_amount",
	"price_currency",
	"price_period",
	"sold_at",
	"asking_price",
	"address_key",
	"size_value",
	"size_unit",
	"layout",
	"rooms",
	"attributes",
	"fetched_at",
] as const;

export function toSaleRow(sale: SaleRecord): SaleRow {
	return {
		id: sale.id,
		source: sale.source,
		source_id: sale.sourceId,
		market: sale.market,
		price_amount: sale.price.amount,
		price_currency: sale.price.currency,
		price_period: sale.price.period,
		sold_at: sale.soldAt,
		asking_price: sale.askingPrice ?? null,
		address_key: sale.addressKey,
		size_value: sale.size?.value ?? null,
		size_unit: sale.size?.unit ?? null,
		layout: sale.layout,
		rooms: sale.rooms === undefined ? null : JSON.stringify(sale.rooms),
		attributes: JSON.stringify(sale.attributes),
		fetched_at: sale.fetchedAt,
	};
}

export function saleRowValues(row: SaleRow): unknown[] {
	return SALE_COLUMNS.map((column) => row[column]);
}

export function toSaleRecord(row: unknown, areaKeys: string[]): SaleRecord {
	const parsed = SaleRowSchema.safeParse(row);
	if (!parsed.success)
		throw new CorruptRecordError(
			"sales",
			recordId(row),
			parsed.error.message,
		);
	const valid = parsed.data;
	const price: Price = {
		amount: valid.price_amount,
		currency: valid.price_currency,
		period: parseEnum(
			"sales",
			valid.id,
			"price_period",
			valid.price_period,
			PRICE_PERIODS,
		),
	};
	const size = saleSize(valid);
	return {
		id: valid.id,
		source: valid.source,
		sourceId: valid.source_id,
		market: parseEnum("sales", valid.id, "market", valid.market, MARKETS),
		price,
		soldAt: valid.sold_at,
		...(valid.asking_price === null
			? {}
			: { askingPrice: valid.asking_price }),
		addressKey: valid.address_key,
		areaKeys,
		...(size === undefined ? {} : { size }),
		layout: parseEnum(
			"sales",
			valid.id,
			"layout",
			valid.layout,
			LAYOUT_TYPES,
		),
		rooms: parseJson<Rooms>("sales", valid.id, "rooms", valid.rooms),
		attributes: requireJson<Attributes>(
			"sales",
			valid.id,
			"attributes",
			valid.attributes,
		),
		fetchedAt: valid.fetched_at,
	};
}

function saleSize(row: SaleRow): Size | undefined {
	if (row.size_value === null && row.size_unit === null) return undefined;
	if (row.size_value === null || row.size_unit === null)
		throw new CorruptRecordError(
			"sales",
			row.id,
			"size: value and unit must be present together",
		);
	return {
		value: row.size_value,
		unit: parseEnum<SizeUnit>("sales", row.id, "size_unit", row.size_unit, [
			"m2",
			"sqft",
		]),
	};
}
