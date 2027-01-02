import { z } from "zod";
import { LAYOUT_TYPES, type Address } from "../domain/dwelling.js";
import { MARKETS, PRICE_PERIODS } from "../domain/offer.js";

const SaleAddressSchema = z.object({
	freeText: z.string().min(1),
	locality: z.string().min(1).optional(),
	region: z.string().min(1).optional(),
	geo: z
		.object({
			lat: z.number().min(-90).max(90),
			lng: z.number().min(-180).max(180),
		})
		.optional(),
});

const SaleSizeSchema = z.object({
	value: z.number().positive(),
	unit: z.enum(["m2", "sqft"]),
});

const SaleRoomsSchema = z.object({
	bedrooms: z.number().int().nonnegative().optional(),
	bathrooms: z.number().int().nonnegative().optional(),
});

/** One normalized historical sale, before the country pack derives address/area keys. */
export const SaleInputSchema = z.object({
	source: z.string().min(1),
	sourceId: z.string().min(1),
	market: z.enum(MARKETS),
	price: z.object({
		amount: z.number().positive(),
		currency: z.string().min(1),
		period: z.enum(PRICE_PERIODS),
	}),
	soldAt: z.string().min(1),
	askingPrice: z.number().positive().optional(),
	address: SaleAddressSchema,
	size: SaleSizeSchema.optional(),
	layout: z.enum(LAYOUT_TYPES),
	rooms: SaleRoomsSchema.optional(),
	attributes: z.record(z.string(), z.unknown()).default({}),
	fetchedAt: z.string().min(1).optional(),
});

/** A normalized historical sale input. */
export type SaleInput = z.infer<typeof SaleInputSchema>;
/** The input address is already checked by the schema. */
export type SaleAddress = z.infer<typeof SaleAddressSchema> & Address;
