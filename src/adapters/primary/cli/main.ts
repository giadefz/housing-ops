#!/usr/bin/env node
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { createDefaultApplication } from "../../../defaults.js";
import { resolveRoot } from "../../secondary/workspace.js";
import { runCli } from "./run.js";

async function main(): Promise<void> {
	await runCli(await createDefaultApplication(resolveRoot()), process.argv);
}

/** True when node started this file. Resolves symlinks: `npm link` runs it through one. */
function isEntryPoint(): boolean {
	const script = fs.realpathSync(process.argv[1]);
	return import.meta.url === pathToFileURL(script).href;
}

if (isEntryPoint()) {
	await main();
}
