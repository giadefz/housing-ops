import { z } from "zod";
import type { PricedHome } from "../../../../core/domain/area-price.js";
import type {
	Address,
	Attributes,
	Size,
} from "../../../../core/domain/dwelling.js";
import { MARKETS, type Price } from "../../../../core/domain/offer.js";
import {
	CorruptRecordError,
	parseEnum,
	recordId,
	requireJson,
} from "./record.js";

/** Every offer with a known size, the last read at the end. */
export const PRICED_HOMES_SQL = `SELECT o.id AS id, o.dwelling_id AS dwelling_id,
	o.market AS market, o.price AS price,
	d.size AS size, d.address AS address, d.attributes AS attributes
	FROM offers o JOIN dwellings d ON d.id = o.dwelling_id
	WHERE d.size IS NOT NULL
	ORDER BY o.fetched_at, o.id`;

const PricedHomeSchema = z.object({
	id: z.string(),
	dwelling_id: z.string(),
	market: z.string(),
	price: z.string(),
	size: z.string(),
	address: z.string(),
	attributes: z.string(),
});

export function toPricedHome(record: unknown): PricedHome {
	const parsed = PricedHomeSchema.safeParse(record);
	if (!parsed.success)
		throw new CorruptRecordError(
			"offers",
			recordId(record),
			parsed.error.message,
		);
	const { id, dwelling_id: dwellingId, ...row } = parsed.data;
	return {
		dwellingId,
		market: parseEnum("offers", id, "market", row.market, MARKETS),
		price: requireJson<Price>("offers", id, "price", row.price),
		size: requireJson<Size>("dwellings", dwellingId, "size", row.size),
		address: requireJson<Address>(
			"dwellings",
			dwellingId,
			"address",
			row.address,
		),
		attributes: requireJson<Attributes>(
			"dwellings",
			dwellingId,
			"attributes",
			row.attributes,
		),
	};
}
