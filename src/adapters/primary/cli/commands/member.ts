import { InviteInputSchema } from "../../../../core/schemas/requests.js";
import { fail, ok } from "../result.js";
import { validationFailure } from "../../shared/validation.js";
import { readString } from "./flags.js";
import type { CommandHandler } from "./types.js";

const USAGE =
	"usage: housing-ops member list | member invite <email> [--role admin|member]";

/** Member commands: list bound members and pending invites, invite an email. */
export const memberCommands: Record<string, CommandHandler> = {
	member: async (app, args) => {
		const [subcommand] = args.rest;
		if (subcommand === "list") return ok(await app.listMembers());
		if (subcommand === "invite")
			return invite(app, args.rest[1], args.flags);
		return fail({ code: "USAGE", message: USAGE });
	},
};

async function invite(
	app: Parameters<CommandHandler>[0],
	email: string | undefined,
	flags: Parameters<CommandHandler>[1]["flags"],
) {
	if (email === undefined) return fail({ code: "USAGE", message: USAGE });
	const parsed = InviteInputSchema.safeParse({
		email,
		role: readString(flags["role"]) ?? undefined,
	});
	if (!parsed.success) return validationFailure(parsed.error);
	return ok(await app.inviteMember(parsed.data));
}
