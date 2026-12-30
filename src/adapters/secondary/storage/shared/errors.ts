import { AppError } from "../../../../core/errors/app-error.js";
import {
	ConflictError,
	StorageUnavailableError,
} from "../../../../core/errors/storage.js";
import type { OfferStorePort } from "../../../../core/ports/store.port.js";

const UNIQUE_PG = "23505";
const SQLITE_CONSTRAINT_PREFIX = "SQLITE_CONSTRAINT";
const BUSY_CODES = new Set([
	"SQLITE_BUSY",
	"SQLITE_LOCKED",
	"40001",
	"40P01",
	"53300",
	"57P01",
	"57P02",
	"57P03",
]);

/** Translates driver error codes into domain storage errors, keeping the cause. */
export function translateStorageError(error: unknown): unknown {
	if (error instanceof AppError) return error;
	const code = errorCode(error);
	if (code === null) return error;
	if (code === UNIQUE_PG || code.startsWith(SQLITE_CONSTRAINT_PREFIX))
		return new ConflictError(error);
	if (BUSY_CODES.has(code)) return new StorageUnavailableError(error);
	return error;
}

function errorCode(error: unknown): string | null {
	if (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		typeof error.code === "string"
	)
		return error.code;
	return null;
}

/** Wraps every store port method so driver errors are translated at the boundary. */
export function translateStorePort(store: OfferStorePort): OfferStorePort {
	const wrapped: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(store)) {
		if (typeof value !== "function") continue;
		wrapped[key] = async (...args: unknown[]) => {
			try {
				return await (value as (...input: unknown[]) => unknown).apply(
					store,
					args,
				);
			} catch (error) {
				throw translateStorageError(error);
			}
		};
	}
	return wrapped as unknown as OfferStorePort;
}
