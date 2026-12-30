import type { IncomingMessage, ServerResponse } from "node:http";
import { errorMessage } from "../../../core/errors/message.js";
import { fail, ok, type Result } from "../shared/result.js";
import { toFailure } from "../shared/failures.js";

const MAX_BODY_BYTES = 1_048_576;

const FAILURE_STATUS: Record<string, number> = {
	VALIDATION: 400,
	USAGE: 400,
	CONFIG_ERROR: 400,
	INVALID_DWELLING: 400,
	INVALID_LISTING: 400,
	INVALID_INVITE: 400,
	INVALID_VERDICT: 400,
	INVALID_PROFILE_VALUE: 400,
	INVALID_TRANSITION: 409,
	UNAUTHENTICATED: 401,
	FORBIDDEN: 403,
	INTERFACE_DISABLED: 403,
	OFFER_NOT_FOUND: 404,
	PROFILE_NOT_FOUND: 404,
	PROFILE_EXISTS: 409,
	PROFILE_PATH_NOT_FOUND: 404,
	FILTER_NOT_FOUND: 404,
	PROVIDER_NOT_FOUND: 404,
	CONFIG_NOT_FOUND: 404,
	WORKSPACE_NOT_INITIALIZED: 404,
	ROUTE_NOT_FOUND: 404,
	METHOD_NOT_ALLOWED: 405,
	INTERNAL_ERROR: 500,
};

/** Sends one result with the HTTP status its failure code implies. */
export function sendResult(
	response: ServerResponse,
	result: Result<unknown>,
): void {
	const status = result.ok ? 200 : (FAILURE_STATUS[result.error.code] ?? 500);
	sendJson(response, status, result);
}

/** Sends a JSON payload with the given status. */
export function sendJson(
	response: ServerResponse,
	status: number,
	payload: unknown,
): void {
	response.writeHead(status, {
		"content-type": "application/json; charset=utf-8",
		"cache-control": "no-store",
	});
	response.end(JSON.stringify(payload));
}

/** Builds an unauthenticated failure result. */
export function unauthenticated(): Result<never> {
	return fail({
		code: "UNAUTHENTICATED",
		message: "request has no valid identity",
		hint: "authenticate the request",
	});
}

/** Builds a forbidden failure result. */
export function forbidden(): Result<never> {
	return fail({
		code: "FORBIDDEN",
		message: "this route requires the admin role",
	});
}

/** Builds a validation failure result. */
export function validationFailure(message: string): Result<never> {
	return fail({ code: "VALIDATION", message });
}

/** Builds the result for an unexpected thrown error. */
export function failureFrom(error: unknown): Result<never> {
	return fail(toFailure(error));
}

/** Reads a JSON request body; undefined when empty. */
export async function readJsonBody(
	request: IncomingMessage,
): Promise<{ ok: true; value: unknown } | { ok: false; message: string }> {
	const text = await readText(request);
	if (!text.ok) return text;
	if (text.value.length === 0) return { ok: true, value: undefined };
	try {
		return { ok: true, value: JSON.parse(text.value) };
	} catch (error) {
		return {
			ok: false,
			message: `body is not JSON: ${errorMessage(error)}`,
		};
	}
}

async function readText(
	request: IncomingMessage,
): Promise<{ ok: true; value: string } | { ok: false; message: string }> {
	const chunks: Buffer[] = [];
	let size = 0;
	for await (const chunk of request) {
		const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
		size += buffer.length;
		if (size > MAX_BODY_BYTES)
			return { ok: false, message: "request body too large" };
		chunks.push(buffer);
	}
	return { ok: true, value: Buffer.concat(chunks).toString("utf8") };
}
