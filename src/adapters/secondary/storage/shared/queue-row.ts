import { z } from "zod";
import { toSquareMeters } from "../../../../core/domain/dwelling.js";
import {
	MARKET_STATUSES,
	USER_STATUSES,
} from "../../../../core/domain/decision.js";
import type { OfferSummary } from "../../../../core/ports/store.port.js";
import {
	CorruptRecordError,
	parseEnum,
	parseJson,
	requireJson,
} from "./record.js";

const QueueRecordSchema = z.object({
	id: z.string(),
	provider: z.string(),
	price: z.string(),
	status: z.string().nullable(),
	user_status: z.string(),
	fetched_at: z.string(),
	address: z.string(),
	size: z.string().nullable(),
	rooms: z.string().nullable(),
	layout: z.string(),
});

interface StoredPrice {
	amount: number;
	currency: string;
}

/** Projects one queue record into a compact offer summary, or throws when malformed. */
export function toSummary(record: unknown): OfferSummary {
	const parsed = QueueRecordSchema.safeParse(record);
	if (!parsed.success)
		throw new CorruptRecordError("queue", "unknown", parsed.error.message);
	const valid = parsed.data;
	const price = requireJson<StoredPrice>(
		"queue",
		valid.id,
		"price",
		valid.price,
	);
	const address = requireJson<{ freeText: string }>(
		"queue",
		valid.id,
		"address",
		valid.address,
	);
	const size = parseJson<{ value: number; unit: "m2" | "sqft" }>(
		"queue",
		valid.id,
		"size",
		valid.size,
	);
	const rooms = parseJson<{ bedrooms?: number }>(
		"queue",
		valid.id,
		"rooms",
		valid.rooms,
	);
	const marketStatus =
		valid.status === null
			? undefined
			: parseEnum(
					"queue",
					valid.id,
					"status",
					valid.status,
					MARKET_STATUSES,
				);
	return {
		id: valid.id,
		provider: valid.provider,
		price: { amount: price.amount, currency: price.currency },
		addressShort: address.freeText,
		bedrooms: rooms?.bedrooms,
		sizeM2:
			size === undefined ? undefined : Math.round(toSquareMeters(size)),
		layout: valid.layout,
		userStatus: parseEnum(
			"queue",
			valid.id,
			"user_status",
			valid.user_status,
			USER_STATUSES,
		),
		fetchedAt: valid.fetched_at,
		...(marketStatus === undefined ? {} : { marketStatus }),
	};
}
