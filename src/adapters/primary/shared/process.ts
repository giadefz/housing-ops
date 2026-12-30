import { formatErrorChain } from "./error-log.js";

/** Installs fatal process guards: log the chain and exit; never resume. */
export function installProcessGuards(prefix: string): void {
	const fail = (kind: string, error: unknown) => {
		process.stderr.write(
			`${prefix}: fatal ${kind}: ${formatErrorChain(error)}\n`,
		);
		process.exit(1);
	};
	process.on("uncaughtException", (error) => fail("exception", error));
	process.on("unhandledRejection", (reason) => fail("rejection", reason));
}
