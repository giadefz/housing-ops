import { AppError } from "./app-error.js";

/** Thrown when dwelling facts are invalid. */
export class InvalidDwellingError extends AppError {
	readonly code = "INVALID_DWELLING" as const;

	constructor(reason: string) {
		super(`invalid dwelling: ${reason}`);
		this.name = "InvalidDwellingError";
	}
}
