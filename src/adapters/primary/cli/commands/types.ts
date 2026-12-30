import type { ApplicationPort } from "../../../../core/ports/application.port.js";
import type { ParsedArgs } from "../argv.js";
import type { Result } from "../result.js";

/** A primary-adapter command: drive one use case, return the wire result. */
export type CommandHandler = (
	app: ApplicationPort,
	args: ParsedArgs,
) => Promise<Result<unknown>> | Result<unknown>;
