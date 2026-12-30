import { describe, expect, it } from "vitest";
import {
	translateStorageError,
	translateStorePort,
} from "../src/adapters/secondary/storage/shared/errors.js";
import {
	ConflictError,
	StorageUnavailableError,
} from "../src/core/errors/storage.js";
import { OfferNotFoundError } from "../src/core/errors/offer.js";
import type { OfferStorePort } from "../src/core/ports/store.port.js";

function coded(
	code: string,
	message = "driver failure",
): Error & {
	code: string;
} {
	return Object.assign(new Error(message), { code });
}

describe("storage error translation", () => {
	it("maps unique violations to conflict errors with the driver cause", () => {
		const pg = translateStorageError(coded("23505"));
		expect(pg).toBeInstanceOf(ConflictError);
		expect(pg).toMatchObject({ code: "CONFLICT", category: "conflict" });
		expect((pg as Error).cause).toBeInstanceOf(Error);

		const sqlite = translateStorageError(coded("SQLITE_CONSTRAINT_UNIQUE"));
		expect(sqlite).toBeInstanceOf(ConflictError);
	});

	it("maps busy and serialization failures to retryable unavailability", () => {
		for (const code of ["SQLITE_BUSY", "40001", "53300"]) {
			const error = translateStorageError(coded(code));
			expect(error).toBeInstanceOf(StorageUnavailableError);
			expect(error).toMatchObject({
				code: "STORAGE_UNAVAILABLE",
				category: "unavailable",
				retryable: true,
			});
		}
	});

	it("leaves application errors and unknown errors unchanged", () => {
		const app = new OfferNotFoundError("x");
		expect(translateStorageError(app)).toBe(app);
		const plain = new Error("boom");
		expect(translateStorageError(plain)).toBe(plain);
	});

	it("wraps store port methods so driver errors translate at the boundary", async () => {
		const store = {
			findOffer: async () => {
				throw coded("SQLITE_BUSY");
			},
			listMembers: async () => [],
		} as unknown as OfferStorePort;
		const translated = translateStorePort(store);
		await expect(translated.findOffer("x")).rejects.toBeInstanceOf(
			StorageUnavailableError,
		);
		expect(await translated.listMembers()).toEqual([]);
	});
});
