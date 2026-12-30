import { AppError } from "./app-error.js";

/** Thrown when a status move is illegal. */
export class InvalidTransitionError extends AppError {
	readonly code = "INVALID_TRANSITION" as const;

	constructor(status: string, action: string) {
		super(`illegal transition from ${status} in ${action}`);
		this.name = "InvalidTransitionError";
	}
}

/** Thrown when a verdict is not allowed for its tier. */
export class InvalidVerdictError extends AppError {
	readonly code = "INVALID_VERDICT" as const;

	constructor(tier: string, verdict: string) {
		super(`verdict "${verdict}" is not valid for tier "${tier}"`);
		this.name = "InvalidVerdictError";
	}
}

/** Thrown when an offer is requested but not stored. */
export class OfferNotFoundError extends AppError {
	readonly code = "OFFER_NOT_FOUND" as const;

	constructor(id: string) {
		super(`offer not found: ${id}`, { hint: "check the offer id" });
		this.name = "OfferNotFoundError";
	}
}
