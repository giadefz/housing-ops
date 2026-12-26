// Proves the comparison: stable on TS against TS, and able to see every rigged difference.
// selftest.mjs --ts-main <f> --work <dir>
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { runScenario } from "./compare.mjs";
import { buildFixtures } from "./fixture.mjs";

const { values } = parseArgs({
	options: { "ts-main": { type: "string" }, work: { type: "string" } },
});
const tsMain = path.resolve(values["ts-main"]);
const work = path.resolve(values.work);
const fixtures = buildFixtures(tsMain, path.join(work, "fixtures"));
const common = { tsMain, work, fixtures, identical: true, quiet: true };
const report = (passed, text) => {
	console.log(`${passed ? "PASS" : "FAIL"} ${text}`);
	if (!passed) process.exitCode = 1;
};

let steps = 0;
let broken = 0;
for (const scenario of ["shell", "reads", "config"]) {
	const result = await runScenario({ ...common, scenario, b: tsMain });
	steps += result.total;
	broken += result.failures.length;
}
report(broken === 0, `reference-deterministic (${steps} steps)`);

// Each mutant must be seen, and only where it was rigged.
const mutants = [
	["key-order", "reads", "stdout"],
	["number-format", "reads", "stdout"],
	["row-order", "reads", "stdout"],
	["exit-code", "shell", "exit"],
	["error-code", "shell", "stdout"],
	["extra-stdout-line", "shell", "stdout"],
	["warning-dropped", "config", "warnings"],
	["db-write", "reads", "database"],
	["wal-moved", "reads", "files"],
];
const b = fileURLToPath(new URL("./mutant.mjs", import.meta.url));
for (const [name, scenario, channel] of mutants) {
	const env = { HOUSING_OPS_MUTANT: name };
	const options = { ...common, scenario, b, env, stopAtFirst: true };
	// Two engines compared with each other may both move the WAL.
	options.identical = channel !== "files";
	const [seen] = (await runScenario(options)).failures;
	const where = seen ? `${seen.name} (${seen.channels})` : "not detected";
	report(seen?.channels === channel, `${name}: ${where}`);
}
