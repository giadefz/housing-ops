import type Database from "better-sqlite3";
import type {
	MarketHistoryQuery,
	SaleRecord,
} from "../../../../core/domain/sale.js";
import { toSaleRecord, toSaleRow } from "../shared/sale-row.js";
import { chunks, placeholders } from "./batch.js";
import type { TableDefinition } from "./migrate.js";

/** Historical sales table. One normalized sale per source record. */
export const saleTable: TableDefinition = {
	table: "sales",
	dependsOn: [],
	createTable: `
CREATE TABLE IF NOT EXISTS sales (
	id TEXT PRIMARY KEY,
	source TEXT NOT NULL,
	source_id TEXT NOT NULL,
	market TEXT NOT NULL,
	price_amount REAL NOT NULL,
	price_currency TEXT NOT NULL,
	price_period TEXT NOT NULL,
	sold_at TEXT NOT NULL,
	asking_price REAL,
	address_key TEXT NOT NULL,
	size_value REAL,
	size_unit TEXT,
	layout TEXT NOT NULL,
	rooms TEXT,
	attributes TEXT NOT NULL,
	fetched_at TEXT NOT NULL,
	UNIQUE(source, source_id)
);
CREATE INDEX IF NOT EXISTS sales_market_sold ON sales (market, price_currency, sold_at DESC);`,
};

/** Area keys per sale, so one sale can be found under district then county. */
export const saleAreaTable: TableDefinition = {
	table: "sale_areas",
	dependsOn: ["sales"],
	createTable: `
CREATE TABLE IF NOT EXISTS sale_areas (
	sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
	area_key TEXT NOT NULL,
	position INTEGER NOT NULL,
	PRIMARY KEY (sale_id, area_key)
);
CREATE INDEX IF NOT EXISTS sale_areas_area ON sale_areas (area_key, sale_id);`,
};

/** Upserts sales and replaces their area keys in one transaction. */
export function saveSales(
	database: Database.Database,
	sales: SaleRecord[],
): number {
	const run = database.transaction(() => {
		const upsert = database.prepare(
			`INSERT INTO sales (id, source, source_id, market, price_amount, price_currency, price_period, sold_at, asking_price, address_key, size_value, size_unit, layout, rooms, attributes, fetched_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET source = excluded.source, source_id = excluded.source_id,
			market = excluded.market, price_amount = excluded.price_amount,
			price_currency = excluded.price_currency, price_period = excluded.price_period,
			sold_at = excluded.sold_at, asking_price = excluded.asking_price,
			address_key = excluded.address_key, size_value = excluded.size_value,
			size_unit = excluded.size_unit, layout = excluded.layout,
			rooms = excluded.rooms, attributes = excluded.attributes, fetched_at = excluded.fetched_at`,
		);
		const deleteAreas = database.prepare(
			"DELETE FROM sale_areas WHERE sale_id = ?",
		);
		const insertArea = database.prepare(
			"INSERT OR IGNORE INTO sale_areas (sale_id, area_key, position) VALUES (?, ?, ?)",
		);
		for (const sale of sales) {
			const row = toSaleRow(sale);
			upsert.run(
				row.id,
				row.source,
				row.source_id,
				row.market,
				row.price_amount,
				row.price_currency,
				row.price_period,
				row.sold_at,
				row.asking_price,
				row.address_key,
				row.size_value,
				row.size_unit,
				row.layout,
				row.rooms,
				row.attributes,
				row.fetched_at,
			);
			deleteAreas.run(row.id);
			for (const [position, area] of [
				...new Set(sale.areaKeys),
			].entries())
				insertArea.run(row.id, area, position);
		}
		return sales.length;
	});
	return run();
}

/** Lists historical sales in the requested areas and time window. */
export function findSales(
	database: Database.Database,
	query: MarketHistoryQuery,
): SaleRecord[] {
	const areas = [...new Set(query.areaKeys)];
	if (areas.length === 0) return [];
	const limit = query.limit ?? 1000;
	const sizeClause = query.withSize ? "AND s.size_value IS NOT NULL" : "";
	const records = database
		.prepare(
			`SELECT DISTINCT s.* FROM sales s
			JOIN sale_areas a ON a.sale_id = s.id
			WHERE a.area_key IN (${placeholders(areas.length)})
			AND s.market = ? AND s.price_currency = ? AND s.price_period = ?
			AND s.sold_at >= ? ${sizeClause}
			ORDER BY s.sold_at DESC, s.id DESC LIMIT ?`,
		)
		.all(
			...areas,
			query.market,
			query.currency,
			query.period,
			query.since,
			limit,
		) as unknown[];
	if (records.length === 0) return [];
	const ids = records.map((record) => String((record as { id: unknown }).id));
	const byId = new Map<string, string[]>();
	for (const chunk of chunks(ids, 200)) {
		const areaRows = database
			.prepare(
				`SELECT sale_id, area_key FROM sale_areas WHERE sale_id IN (${placeholders(chunk.length)}) ORDER BY sale_id, position`,
			)
			.all(...chunk) as Array<{ sale_id: string; area_key: string }>;
		for (const row of areaRows) {
			const list = byId.get(row.sale_id) ?? [];
			list.push(row.area_key);
			byId.set(row.sale_id, list);
		}
	}
	return records.map((record) => {
		const id = String((record as { id: unknown }).id);
		return toSaleRecord(record, byId.get(id) ?? []);
	});
}

/** Counts stored historical sales. */
export function countSales(database: Database.Database): number {
	const row = database
		.prepare("SELECT COUNT(*) AS count FROM sales")
		.get() as { count: number } | undefined;
	return row?.count ?? 0;
}
