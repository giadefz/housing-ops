import { AppError } from "./app-error.js";

/** Thrown when a filter id is requested but no available filter provides it. */
export class FilterNotFoundError extends AppError {
	readonly code = "FILTER_NOT_FOUND" as const;

	constructor(id: string) {
		super(`filter not found: ${id}`, {
			hint: "list available filters to find configured ids",
		});
		this.name = "FilterNotFoundError";
	}
}
