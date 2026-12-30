/** Splits items into chunks of at most size, keeping order. */
export function chunks<T>(items: readonly T[], size: number): T[][] {
	const result: T[][] = [];
	for (let start = 0; start < items.length; start += size)
		result.push(items.slice(start, start + size));
	return result;
}

/** Question-mark placeholders for a list of values. */
export function placeholders(count: number): string {
	return Array.from({ length: count }, () => "?").join(", ");
}
