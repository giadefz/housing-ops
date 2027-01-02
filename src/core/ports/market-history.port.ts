import type { MarketHistoryQuery, SaleRecord } from "../domain/sale.js";

/** Read access to stored historical sales. */
export interface MarketHistoryPort {
	findSales(query: MarketHistoryQuery): Promise<SaleRecord[]>;
}

/** Writes and reads historical sales, implemented by the datastore adapters. */
export interface SaleStorePort extends MarketHistoryPort {
	saveSales(sales: SaleRecord[]): Promise<number>;
	countSales(): Promise<number>;
}
