import type { Client } from "pg";
import type {
	MarketHistoryQuery,
	SaleRecord,
} from "../../../../core/domain/sale.js";
import {
	SALE_COLUMNS,
	saleRowValues,
	toSaleRecord,
	toSaleRow,
} from "../shared/sale-row.js";
import { chunks, countFrom, one, rows, unique, valuesClause } from "./batch.js";
import { inTransaction } from "./offer.js";
import type { TableDefinition } from "./migrate.js";

/** Historical sales table. One normalized sale per source record. */
export const saleTable: TableDefinition = {
	table: "sales",
	dependsOn: [],
	statements: [
		`CREATE TABLE IF NOT EXISTS sales (
	id TEXT PRIMARY KEY,
	source TEXT NOT NULL,
	source_id TEXT NOT NULL,
	market TEXT NOT NULL,
	price_amount DOUBLE PRECISION NOT NULL,
	price_currency TEXT NOT NULL,
	price_period TEXT NOT NULL,
	sold_at TEXT NOT NULL,
	asking_price DOUBLE PRECISION,
	address_key TEXT NOT NULL,
	size_value DOUBLE PRECISION,
	size_unit TEXT,
	layout TEXT NOT NULL,
	rooms TEXT,
	attributes TEXT NOT NULL,
	fetched_at TEXT NOT NULL,
	UNIQUE(source, source_id)
)`,
		`CREATE INDEX IF NOT EXISTS sales_market_sold ON sales (market, price_currency, sold_at DESC)`,
	],
};

/** Area keys per sale, so one sale can be found under district then county. */
export const saleAreaTable: TableDefinition = {
	table: "sale_areas",
	dependsOn: ["sales"],
	statements: [
		`CREATE TABLE IF NOT EXISTS sale_areas (
	sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
	area_key TEXT NOT NULL,
	position INTEGER NOT NULL,
	PRIMARY KEY (sale_id, area_key)
)`,
		`CREATE INDEX IF NOT EXISTS sale_areas_area ON sale_areas (area_key, sale_id)`,
	],
};

/** Upserts sales and replaces their area keys in one transaction. */
export async function saveSales(
	client: Client,
	sales: SaleRecord[],
): Promise<number> {
	if (sales.length === 0) return 0;
	await inTransaction(client, async () => {
		for (const batch of chunks(sales, 100)) {
			const rowValues = batch.flatMap((sale) =>
				saleRowValues(toSaleRow(sale)),
			);
			await client.query(
				`INSERT INTO sales (${SALE_COLUMNS.join(", ")})
				VALUES ${valuesClause(SALE_COLUMNS.length, batch.length)}
				ON CONFLICT(id) DO UPDATE SET source = EXCLUDED.source, source_id = EXCLUDED.source_id,
				market = EXCLUDED.market, price_amount = EXCLUDED.price_amount,
				price_currency = EXCLUDED.price_currency, price_period = EXCLUDED.price_period,
				sold_at = EXCLUDED.sold_at, asking_price = EXCLUDED.asking_price,
				address_key = EXCLUDED.address_key, size_value = EXCLUDED.size_value,
				size_unit = EXCLUDED.size_unit, layout = EXCLUDED.layout,
				rooms = EXCLUDED.rooms, attributes = EXCLUDED.attributes, fetched_at = EXCLUDED.fetched_at`,
				rowValues,
			);
			const ids = batch.map((sale) => sale.id);
			await client.query(
				"DELETE FROM sale_areas WHERE sale_id = ANY($1::text[])",
				[ids],
			);
			const areaRows = batch.flatMap((sale) =>
				unique(sale.areaKeys).map((area, position) => [
					sale.id,
					area,
					position,
				]),
			);
			if (areaRows.length > 0) {
				const values = areaRows.flat();
				await client.query(
					`INSERT INTO sale_areas (sale_id, area_key, position)
					VALUES ${valuesClause(3, areaRows.length)}
					ON CONFLICT (sale_id, area_key) DO NOTHING`,
					values,
				);
			}
		}
	});
	return sales.length;
}

/** Lists historical sales in the requested areas and time window. */
export async function findSales(
	client: Client,
	query: MarketHistoryQuery,
): Promise<SaleRecord[]> {
	const areas = unique(query.areaKeys);
	if (areas.length === 0) return [];
	const limit = query.limit ?? 1000;
	const sizeClause = query.withSize ? "AND s.size_value IS NOT NULL" : "";
	const records = await rows(
		client,
		`SELECT DISTINCT s.* FROM sales s
		JOIN sale_areas a ON a.sale_id = s.id
		WHERE a.area_key = ANY($1::text[])
		AND s.market = $2 AND s.price_currency = $3 AND s.price_period = $4
		AND s.sold_at >= $5 ${sizeClause}
		ORDER BY s.sold_at DESC, s.id DESC LIMIT $6`,
		[areas, query.market, query.currency, query.period, query.since, limit],
	);
	if (records.length === 0) return [];
	const ids = records.map((record) => String(record.id));
	const areaRows = await rows<{ sale_id: string; area_key: string }>(
		client,
		"SELECT sale_id, area_key FROM sale_areas WHERE sale_id = ANY($1::text[]) ORDER BY sale_id, position",
		[ids],
	);
	const byId = new Map<string, string[]>();
	for (const row of areaRows) {
		const list = byId.get(row.sale_id) ?? [];
		list.push(row.area_key);
		byId.set(row.sale_id, list);
	}
	return records.map((record) => {
		const id = String(record.id);
		return toSaleRecord(record, byId.get(id) ?? []);
	});
}

/** Counts stored historical sales. */
export async function countSales(client: Client): Promise<number> {
	const record = await one(
		client,
		"SELECT COUNT(*)::int AS count FROM sales",
	);
	return countFrom(record);
}
