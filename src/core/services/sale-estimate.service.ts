import { areaKeysOf } from "../domain/area-keys.js";
import type { CountryPack } from "../domain/country-pack.js";
import type { Dwelling } from "../domain/dwelling.js";
import type { Offer } from "../domain/offer.js";
import {
	estimateSalePrice,
	type SaleSubject,
} from "../domain/sale-estimate.js";
import type { SaleEstimate } from "../domain/sale.js";
import type { ClockPort } from "../ports/clock.port.js";
import type { MarketHistoryPort } from "../ports/market-history.port.js";

/** The highest number of nearby sales read for one valuation. */
const SALE_QUERY_LIMIT = 5000;

/** Predicts the sale price of one offer from historical comparable sales. */
export interface OfferSaleEstimateRequest {
	history: MarketHistoryPort;
	pack: CountryPack;
	clock: ClockPort;
	offer: Offer;
	dwelling: Dwelling;
}

/** Values the offer's dwelling against stored historical sales in its areas. */
export async function estimateOfferSalePrice(
	request: OfferSaleEstimateRequest,
): Promise<SaleEstimate | undefined> {
	const { history, pack, clock, offer, dwelling } = request;
	if (offer.market !== "buy" || dwelling.size === undefined) return undefined;
	const areaKeys = areaKeysOf(dwelling.address, dwelling.attributes, pack);
	if (areaKeys.length === 0) return undefined;
	const asOf = clock.now();
	const asOfMs = Date.parse(asOf);
	if (!Number.isFinite(asOfMs)) return undefined;
	const since = new Date(
		asOfMs - 3 * 365.25 * 24 * 60 * 60 * 1000,
	).toISOString();
	const sales = await history.findSales({
		market: offer.market,
		currency: offer.price.currency,
		period: offer.price.period,
		areaKeys,
		since,
		withSize: true,
		limit: SALE_QUERY_LIMIT,
	});
	const subject: SaleSubject = {
		market: offer.market,
		price: offer.price,
		size: dwelling.size,
		rooms: dwelling.rooms,
		layout: dwelling.layout,
		attributes: dwelling.attributes,
		address: dwelling.address,
	};
	return estimateSalePrice(subject, sales, areaKeys, asOf);
}
