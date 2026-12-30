#!/usr/bin/env node
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { createApplication } from "../../../bundled.js";
import { resolveRoot } from "../../secondary/workspace.js";
import { installProcessGuards } from "../shared/process.js";
import { fail } from "./result.js";
import { toFailure } from "./failures.js";
import { finish, runCli } from "./run.js";

async function main(): Promise<void> {
	try {
		await runCli(await createApplication(resolveRoot()), process.argv);
	} catch (error) {
		finish(fail(toFailure(error)));
	}
}

/** True when node started this file. Resolves symlinks: `npm link` runs it through one. */
function isEntryPoint(): boolean {
	const script = fs.realpathSync(process.argv[1]);
	return import.meta.url === pathToFileURL(script).href;
}

if (isEntryPoint()) {
	installProcessGuards("housing-ops");
	await main();
}
