import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const originalArgv = process.argv;
let cleanups: Array<() => void> = [];
afterEach(() => {
	process.argv = originalArgv;
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	for (const cleanup of cleanups) cleanup();
	cleanups = [];
});

/** Links the checkout into a temp directory, the way `npm link` does. */
function linkedCheckout(): string {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), "housing-ops-"));
	const link = path.join(directory, "linked");
	fs.symlinkSync(process.cwd(), link, "junction");
	vi.stubEnv("HOUSING_OPS_ROOT", directory);
	cleanups.push(() => {
		fs.unlinkSync(link);
		fs.rmSync(directory, { recursive: true, force: true });
	});
	return link;
}

describe("CLI entry point", () => {
	it("runs when started through a symlink", async () => {
		const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
		const entry = path.join(
			linkedCheckout(),
			"src/adapters/primary/cli/main.ts",
		);
		process.argv = [process.execPath, entry, "version"];
		await import("../src/adapters/primary/cli/main.js");
		const printed = write.mock.calls.map(([chunk]) => String(chunk));
		expect(printed.join("")).toContain('"ok": true');
	});
});
