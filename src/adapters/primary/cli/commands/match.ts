import { CLI_MEMBER_ID } from "../identity.js";
import { fail, ok } from "../result.js";
import type { CommandHandler } from "./types.js";

/** Match command: list the offers this member and somebody else both like. */
export const matchCommands: Record<string, CommandHandler> = {
	match: async (app, args) => {
		if (args.rest[0] === "list")
			return ok(await app.listMatches({ memberId: CLI_MEMBER_ID }));
		return fail({
			code: "USAGE",
			message: "usage: housing-ops match list",
		});
	},
};
