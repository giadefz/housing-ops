import type { FailureCode } from "../../../core/errors/codes.js";
import type { ErrorDetail } from "../../../core/errors/details.js";
import { API_VERSION } from "../../../core/version.js";

/** A successful result carrying its payload. */
export interface OkResult<T> {
	ok: true;
	version: number;
	data: T;
}

/** A machine-readable failure: stable code for branching, human message, next step, and details. */
export interface Failure {
	code: FailureCode;
	message: string;
	hint?: string;
	details?: ErrorDetail[];
	retryable?: true;
}

/** A failed result. Empty results are ok, never fail. */
export interface FailResult {
	ok: false;
	version: number;
	error: Failure;
}

/** The versioned JSON contract between the core and every interface: exactly one result per command. */
export type Result<T> = OkResult<T> | FailResult;

export function ok<T>(data: T): Result<T> {
	return { ok: true, version: API_VERSION, data };
}

export function fail(failure: Failure): FailResult {
	return { ok: false, version: API_VERSION, error: failure };
}
