import { describe, expect, it } from "vitest";
import { API_VERSION } from "../src/core/version.js";
import { fail, ok } from "../src/adapters/primary/cli/result.js";

describe("result", () => {
	it("ok carries version and data", () => {
		expect(ok({ a: 1 })).toEqual({
			ok: true,
			version: API_VERSION,
			data: { a: 1 },
		});
	});
	it("fail carries code, message, and optional hint", () => {
		expect(fail({ code: "VALIDATION", message: "nope" })).toEqual({
			ok: false,
			version: API_VERSION,
			error: { code: "VALIDATION", message: "nope" },
		});
		const withHint = fail({
			code: "VALIDATION",
			message: "nope",
			hint: "try this",
		});
		expect(withHint.ok).toBe(false);
		if (!withHint.ok) expect(withHint.error.hint).toBe("try this");
	});
});
