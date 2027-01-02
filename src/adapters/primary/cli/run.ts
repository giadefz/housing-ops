import type { ApplicationPort } from "../../../core/ports/application.port.js";
import { parseArgs, type ParsedArgs } from "./argv.js";
import { formatErrorChain } from "../shared/error-log.js";
import { fail, type Result } from "./result.js";
import { toFailure } from "./failures.js";
import { agentCommands } from "./commands/agent.js";
import { help } from "./commands/help.js";
import { feedCommands } from "./commands/feed.js";
import { filterCommands } from "./commands/filter.js";
import { interactCommands } from "./commands/interact.js";
import { matchCommands } from "./commands/match.js";
import { offerCommands } from "./commands/offer.js";
import { profileCommands } from "./commands/profile.js";
import { providerCommands } from "./commands/provider.js";
import { publishCommands } from "./commands/publish.js";
import { queueCommands } from "./commands/queue.js";
import { salesCommands } from "./commands/sales.js";
import { scanCommands } from "./commands/scan.js";
import { initCommands } from "./commands/init.js";
import { memberCommands } from "./commands/member.js";
import { configCommands } from "./commands/config.js";
import { systemCommands } from "./commands/system.js";
import { verdictCommands } from "./commands/verdict.js";
import type { CommandHandler } from "./commands/types.js";

const commandHandlers: Record<string, CommandHandler> = {
	...systemCommands,
	...initCommands,
	...memberCommands,
	...configCommands,
	...offerCommands,
	...providerCommands,
	...filterCommands,
	...queueCommands,
	...matchCommands,
	...feedCommands,
	...verdictCommands,
	...agentCommands,
	...interactCommands,
	...profileCommands,
	...publishCommands,
	...salesCommands,
	...scanCommands,
};

/** Drives the application for one CLI invocation: parse, dispatch, print, set the exit code. */
export async function runCli(
	app: ApplicationPort,
	argv: string[],
): Promise<void> {
	const args = parseArgs(argv);
	if (
		args.command === null ||
		args.command === "help" ||
		args.flags["help"] === true
	) {
		finish(help());
		return;
	}
	await dispatch(app, args);
}

async function dispatch(app: ApplicationPort, args: ParsedArgs): Promise<void> {
	const handler = commandHandlers[args.command ?? ""];
	if (handler === undefined) {
		finish(fail(unknownCommand(args.command ?? "")));
		return;
	}
	try {
		finish(await handler(app, args));
	} catch (error) {
		process.stderr.write(`housing-ops: ${formatErrorChain(error)}\n`);
		finish(fail(toFailure(error)));
	}
}

/** Prints one result to stdout and sets the exit code. */
export function finish(result: Result<unknown>): void {
	process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
	process.exitCode = exitCodeFor(result);
}

function exitCodeFor(result: Result<unknown>): number {
	if (result.ok) return 0;
	if (
		result.error.code === "USAGE" ||
		result.error.code === "UNKNOWN_COMMAND"
	)
		return 2;
	return 1;
}

function unknownCommand(command: string): {
	code: "UNKNOWN_COMMAND";
	message: string;
	hint: string;
} {
	return {
		code: "UNKNOWN_COMMAND",
		message: `unknown command: ${command}`,
		hint: "run housing-ops help for the command list",
	};
}
