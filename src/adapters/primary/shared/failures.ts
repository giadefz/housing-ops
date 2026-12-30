import { AppError } from "../../../core/errors/app-error.js";
import type { Failure } from "./result.js";

/** Maps a thrown error to a safe wire failure. Unknown errors stay opaque. */
export function toFailure(error: unknown): Failure {
	if (error instanceof AppError) {
		return {
			code: error.code,
			message: error.message,
			...(error.hint === undefined ? {} : { hint: error.hint }),
			...(error.details === undefined ? {} : { details: error.details }),
			...(error.retryable ? { retryable: true } : {}),
		};
	}
	return { code: "INTERNAL_ERROR", message: "internal error" };
}
