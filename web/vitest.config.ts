import { defineConfig } from "vitest/config";

// Checks are named *.check.ts so the repository root test run does not collect them.
export default defineConfig({
	test: {
		include: ["src/**/*.check.ts"],
		environment: "node",
	},
});
