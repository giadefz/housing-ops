import type { ErrorDetail } from "./details.js";
import { categoryOf, type ErrorCategory, type FailureCode } from "./codes.js";

/** Options for constructing an application error. */
export interface AppErrorOptions extends ErrorOptions {
	hint?: string;
	details?: ErrorDetail[];
}

/** Base class for every error the application raises. Carries its wire contract. */
export abstract class AppError extends Error {
	/** Stable machine-readable code; unique per error kind. */
	abstract readonly code: FailureCode;
	/** Optional next step for the caller (neutral wording, no interface-specific syntax). */
	readonly hint?: string;
	/** Structured details, e.g. validation issues. */
	readonly details?: ErrorDetail[];
	/** True when the operation may succeed if retried. */
	readonly retryable: boolean = false;

	constructor(message: string, options: AppErrorOptions = {}) {
		super(
			message,
			options.cause === undefined ? undefined : { cause: options.cause },
		);
		this.hint = options.hint;
		this.details = options.details;
	}

	/** The error's category, derived from its code. */
	get category(): ErrorCategory {
		return categoryOf(this.code);
	}
}
