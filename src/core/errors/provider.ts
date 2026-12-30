import { AppError } from "./app-error.js";

/** Thrown when a provider cannot fetch or emits invalid interchange. */
export class ProviderError extends AppError {
	readonly code = "PROVIDER_ERROR" as const;

	constructor(provider: string, reason: string, cause?: unknown) {
		super(`provider ${provider}: ${reason}`, {
			cause,
			hint: "the provider command must print the listing interchange on stdout",
		});
		this.name = "ProviderError";
	}
}

/** Thrown when a provider id is requested but not configured. */
export class ProviderNotFoundError extends AppError {
	readonly code = "PROVIDER_NOT_FOUND" as const;

	constructor(id: string) {
		super(`provider not found: ${id}`, {
			hint: "check the provider id in the shared config",
		});
		this.name = "ProviderNotFoundError";
	}
}
