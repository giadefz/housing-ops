import type {
	Address,
	Attributes,
	LayoutType,
	Rooms,
	Size,
} from "./dwelling.js";
import type { Market, Price } from "./offer.js";

/** One historical completed sale, normalized from a source. */
export interface SaleRecord {
	id: string;
	source: string;
	sourceId: string;
	market: Market;
	price: Price;
	soldAt: string;
	askingPrice?: number;
	addressKey: string;
	/** Areas from most specific to broadest, for comparable searches. */
	areaKeys: string[];
	size?: Size;
	layout: LayoutType;
	rooms?: Rooms;
	attributes: Attributes;
	fetchedAt: string;
}

/** A sale before the country pack derives its address and area keys. */
export interface SaleInput {
	source: string;
	sourceId: string;
	market: Market;
	price: Price;
	soldAt: string;
	askingPrice?: number;
	address: Address;
	size?: Size;
	layout: LayoutType;
	rooms?: Rooms;
	attributes: Attributes;
	fetchedAt?: string;
}

/** What a comparable-sale query asks storage for. */
export interface MarketHistoryQuery {
	market: Market;
	currency: string;
	period: Price["period"];
	areaKeys: string[];
	since: string;
	withSize?: boolean;
	limit?: number;
}

/** A prediction of what a home would sell for, with range and evidence count. */
export interface SaleEstimate {
	amount: number;
	low: number;
	high: number;
	currency: string;
	confidence: "low" | "medium" | "high";
	/** How many sales the estimate came from. */
	homes: number;
	medianPerM2: number;
	/** The area level used, from most specific to broadest. */
	areas: string[];
	method: string;
	asOf: string;
}
