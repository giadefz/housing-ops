import type { z } from "zod";
import { ok, type Result } from "../../shared/result.js";
import { validationFailure } from "../../shared/validation.js";
import type { RouteContext } from "../router.js";
import type { Actor } from "../auth.js";

/** A parsed value or the failure result to return. */
export type ParsedValue<T> =
	{ ok: true; value: T } | { ok: false; result: Result<never> };

/** Validates input against a schema, turning failures into a VALIDATION result. */
export function parseInput<T>(
	schema: z.ZodType<T>,
	input: unknown,
): ParsedValue<T> {
	const parsed = schema.safeParse(input);
	if (!parsed.success)
		return { ok: false, result: validationFailure(parsed.error) };
	return { ok: true, value: parsed.data };
}

/** The authenticated actor of a member or admin route. */
export function requireActor(context: RouteContext): Actor {
	if (context.actor === null)
		throw new Error("route requires an authenticated actor");
	return context.actor;
}

/** Validates input against a schema, runs the use case, and wraps its data. */
export async function respond<T>(
	schema: z.ZodType<T>,
	input: unknown,
	use: (value: T) => Promise<unknown>,
): Promise<Result<unknown>> {
	const parsed = parseInput(schema, input);
	if (!parsed.ok) return parsed.result;
	return ok(await use(parsed.value));
}
