import type { IncomingMessage, ServerResponse } from "node:http";
import { categoryOf, type ErrorCategory } from "../../../core/errors/codes.js";
import type { ErrorDetail } from "../../../core/errors/details.js";
import { errorMessage } from "../../../core/errors/message.js";
import { fail, type FailResult, type Result } from "../shared/result.js";

const MAX_BODY_BYTES = 1_048_576;

const STATUS_BY_CATEGORY: Record<ErrorCategory, number> = {
	validation: 400,
	not_found: 404,
	conflict: 409,
	unauthenticated: 401,
	forbidden: 403,
	method_not_allowed: 405,
	rate_limited: 429,
	upstream: 502,
	unavailable: 503,
	internal: 500,
};

const STATUS_TITLES: Record<number, string> = {
	400: "Bad Request",
	401: "Unauthorized",
	403: "Forbidden",
	404: "Not Found",
	405: "Method Not Allowed",
	409: "Conflict",
	429: "Too Many Requests",
	500: "Internal Server Error",
	502: "Bad Gateway",
	503: "Service Unavailable",
};

/** Per-request values every response needs. */
export interface ResponseMeta {
	requestId: string;
	path: string;
}

interface ProblemDetails {
	type: string;
	title: string;
	status: number;
	detail: string;
	instance: string;
	code: string;
	hint?: string;
	errors?: Array<{ pointer: string; detail: string }>;
	requestId: string;
}

/** Sends one result: ok as JSON data, failure as RFC 9457 Problem Details. */
export function sendResult(
	response: ServerResponse,
	result: Result<unknown>,
	meta: ResponseMeta,
): void {
	if (result.ok) {
		sendJson(response, 200, result);
		return;
	}
	const failure = result.error;
	const category = categoryOf(failure.code);
	const status = STATUS_BY_CATEGORY[category];
	const problem: ProblemDetails = {
		type: `https://housing-ops.dev/problems/${failure.code.toLowerCase().replaceAll("_", "-")}`,
		title: STATUS_TITLES[status] ?? "Error",
		status,
		detail: failure.message,
		instance: meta.path,
		code: failure.code,
		...(failure.hint === undefined ? {} : { hint: failure.hint }),
		...(failure.details === undefined
			? {}
			: { errors: failure.details.map(toIssue) }),
		requestId: meta.requestId,
	};
	const headers: Record<string, string> = {
		"content-type": "application/problem+json; charset=utf-8",
		"cache-control": "no-store",
	};
	if (failure.retryable && (status === 429 || status === 503))
		headers["retry-after"] = "1";
	response.writeHead(status, headers);
	response.end(JSON.stringify(problem));
}

function toIssue(detail: ErrorDetail): { pointer: string; detail: string } {
	return { pointer: toPointer(detail.path), detail: detail.message };
}

function toPointer(path: string): string {
	if (path.length === 0) return "";
	const segments = path
		.split(".")
		.map((segment) => segment.replaceAll("~", "~0").replaceAll("/", "~1"));
	return `/${segments.join("/")}`;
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
export function unauthenticated(): FailResult {
	return fail({
		code: "UNAUTHENTICATED",
		message: "request has no valid identity",
		hint: "authenticate the request",
	});
}

/** Builds a forbidden failure result. */
export function forbidden(): FailResult {
	return fail({
		code: "FORBIDDEN",
		message: "this route requires the admin role",
	});
}

/** Builds a validation failure result for a malformed body. */
export function validationFailure(message: string): FailResult {
	return fail({
		code: "VALIDATION",
		message,
		details: [{ path: "", message }],
	});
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
