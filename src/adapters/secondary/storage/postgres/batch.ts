import type { Client, QueryResultRow } from "pg";

/** Splits items into chunks of at most size, keeping order. */
export function chunks<T>(items: readonly T[], size: number): T[][] {
	const result: T[][] = [];
	for (let start = 0; start < items.length; start += size)
		result.push(items.slice(start, start + size));
	return result;
}

/** Removes duplicate values while keeping order. */
export function unique<T>(values: T[]): T[] {
	return [...new Set(values)];
}

/** Runs a query and returns its rows. */
export async function rows<Row extends QueryResultRow>(
	client: Client,
	text: string,
	values: unknown[] = [],
): Promise<Row[]> {
	const result = await client.query<Row>(text, values);
	return result.rows;
}

/** Runs a query and returns its first row, or undefined. */
export async function one<Row extends QueryResultRow>(
	client: Client,
	text: string,
	values: unknown[] = [],
): Promise<Row | undefined> {
	const result = await client.query<Row>(text, values);
	return result.rows[0];
}

/** Builds a multi-row VALUES clause with numbered placeholders. */
export function valuesClause(rowWidth: number, rowCount: number): string {
	const rows: string[] = [];
	let index = 1;
	for (let row = 0; row < rowCount; row += 1) {
		const columns: string[] = [];
		for (let column = 0; column < rowWidth; column += 1)
			columns.push(`$${index++}`);
		rows.push(`(${columns.join(", ")})`);
	}
	return rows.join(", ");
}

/** Reads a COUNT column as a number: Postgres returns bigint as text. */
export function countFrom(record: { count?: unknown } | undefined): number {
	const value = record?.count;
	if (typeof value === "number") return value;
	if (typeof value === "string") return Number(value);
	return 0;
}
