import { AppError, type AppErrorOptions } from "./app-error.js";

/** Thrown when a listing fails the interchange. */
export class InvalidListingError extends AppError {
	readonly code = "INVALID_LISTING" as const;

	constructor(reason: string, options?: AppErrorOptions) {
		super(`invalid listing: ${reason}`, options);
		this.name = "InvalidListingError";
	}
}
