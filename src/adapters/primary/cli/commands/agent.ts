import { CLI_MEMBER_ID } from "../identity.js";
import { fail, ok } from "../result.js";
import type { CommandHandler } from "./types.js";

const USAGE = "usage: housing-ops agent analyse <offer-id> [--force]";

/** Agent command: have the configured model analyse one offer. */
export const agentCommands: Record<string, CommandHandler> = {
	agent: async (app, args) => {
		if (args.rest[0] !== "analyse" || args.rest[1] === undefined)
			return fail({ code: "USAGE", message: USAGE });
		return ok(
			await app.analyseOffer({
				memberId: CLI_MEMBER_ID,
				offerId: args.rest[1],
				force: args.flags["force"] === true,
			}),
		);
	},
};
