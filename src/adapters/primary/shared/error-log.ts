import { errorMessage } from "../../../core/errors/message.js";

/** Walks an error and its causes/aggregates into a human-readable stderr block. */
export function formatErrorChain(error: unknown): string {
	const parts: string[] = [];
	const seen = new Set<unknown>();
	let current: unknown = error;
	while (current !== undefined && current !== null && !seen.has(current)) {
		seen.add(current);
		parts.push(describeOne(current));
		if (current instanceof AggregateError) {
			for (const inner of current.errors)
				parts.push(formatNested(inner, seen));
		}
		current = current instanceof Error ? current.cause : undefined;
	}
	return parts.join("\ncaused by: ");
}

function formatNested(error: unknown, seen: Set<unknown>): string {
	if (seen.has(error)) return "...";
	seen.add(error);
	return `aggregate: ${formatErrorChain(error)}`;
}

function describeOne(error: unknown): string {
	if (error instanceof Error)
		return error.stack ?? `${error.name}: ${error.message}`;
	return String(error);
}

/** Structured log record for one failed request. */
export function serializeError(error: unknown): unknown {
	if (error instanceof AggregateError) {
		return {
			name: error.name,
			message: error.message,
			stack: error.stack,
			cause:
				error.cause === undefined
					? undefined
					: serializeError(error.cause),
			errors: error.errors.map(serializeError),
		};
	}
	if (error instanceof Error) {
		return {
			name: error.name,
			message: error.message,
			stack: error.stack,
			cause:
				error.cause === undefined
					? undefined
					: serializeError(error.cause),
		};
	}
	return { message: errorMessage(error) };
}

/** Writes one structured error log line. */
export function logError(
	log: (message: string) => void,
	prefix: string,
	context: Record<string, unknown>,
	error: unknown,
): void {
	log(
		`${prefix}: ${JSON.stringify({
			...context,
			error: serializeError(error),
		})}`,
	);
}
