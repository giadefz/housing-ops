import {
	agentFromEnv,
	agentLimitsFromEnv,
} from "./adapters/secondary/agent/openai-compatible.js";
import { readInstance, writeInstance } from "./adapters/secondary/instance.js";
import { storeFactory } from "./adapters/secondary/store-factory.js";
import { systemClock } from "./adapters/secondary/system-clock.js";
import { readWorkspaceFiles } from "./adapters/secondary/workspace.js";
import { composeApplication } from "./composition/index.js";
import { irelandPack } from "./countries/ie/pack.js";
import type { ApplicationPort } from "./core/ports/application.port.js";
import type { InstanceInterface } from "./core/schemas/instance.js";
import { assertInterfaceEnabled } from "./core/services/instance.service.js";

/** Builds the application with the bundled adapters, gated on the chosen interface. */
export async function createApplication(
	root: string,
	interfaceName: InstanceInterface = "cli",
): Promise<ApplicationPort> {
	assertInterfaceEnabled(readInstance(root), interfaceName);
	return composeApplication(root, {
		storeFactory,
		readWorkspaceFiles: readWorkspaceFiles,
		writeInstance,
		clock: systemClock,
		pack: irelandPack,
		agent: agentFromEnv(process.env),
		agentLimits: agentLimitsFromEnv(process.env),
		warn: (message) =>
			process.stderr.write(`housing-ops: warning: ${message}\n`),
	});
}
