import { AppError } from "./app-error.js";

/** Thrown when a datastore has not been initialized for a workspace. */
export class StoreNotInitializedError extends AppError {
	readonly code = "WORKSPACE_NOT_INITIALIZED" as const;

	constructor(root: string) {
		super(`no datastore under ${root}`, {
			hint: "initialize the instance first",
		});
		this.name = "StoreNotInitializedError";
	}
}

/** Thrown when a write conflicts with an existing record. */
export class ConflictError extends AppError {
	readonly code = "CONFLICT" as const;

	constructor(cause?: unknown) {
		super("resource conflict", { cause });
		this.name = "ConflictError";
	}
}

/** Thrown when the datastore is temporarily unavailable or busy. */
export class StorageUnavailableError extends AppError {
	readonly code = "STORAGE_UNAVAILABLE" as const;
	override readonly retryable = true;

	constructor(cause?: unknown) {
		super("storage is temporarily unavailable", {
			cause,
			hint: "retry the request",
		});
		this.name = "StorageUnavailableError";
	}
}
