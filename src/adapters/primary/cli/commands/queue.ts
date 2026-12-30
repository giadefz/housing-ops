import { QueueInputSchema } from "../../../../core/schemas/requests.js";
import type { Flags } from "../argv.js";
import { fail, ok } from "../result.js";
import { validationFailure } from "../../shared/validation.js";
import { CLI_MEMBER_ID } from "../identity.js";
import { readNumber, readString } from "./flags.js";
import type { CommandHandler } from "./types.js";

/** Queue command: parse a queue request and list one page. */
export const queueCommands: Record<string, CommandHandler> = {
	queue: async (app, args) => {
		const parsed = QueueInputSchema.safeParse(queueRequest(args.flags));
		if (!parsed.success) return validationFailure(parsed.error);
		return ok(
			await app.listQueue({
				memberId: CLI_MEMBER_ID,
				queue: parsed.data,
			}),
		);
	},
};

function queueRequest(flags: Flags): unknown {
	return {
		status: readString(flags["status"]),
		limit: readNumber(flags["limit"]),
	};
}
