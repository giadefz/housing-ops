import { z } from "zod";
import { ConfigSchema } from "../../../../core/schemas/config.js";
import { InviteInputSchema } from "../../../../core/schemas/requests.js";
import { ok } from "../../shared/result.js";
import type { Route } from "../router.js";
import { parseInput, requireActor } from "./parse.js";

const ScanBodySchema = z.object({
	providerId: z.string().min(1).optional(),
});

/** Admin routes: shared config, scan, catalog, and validation. */
export const adminRoutes: Route[] = [
	{
		method: "GET",
		path: "/admin/config",
		access: "admin",
		handle: async (context) => ok(await context.app.getConfig()),
	},
	{
		method: "PUT",
		path: "/admin/config",
		access: "admin",
		handle: async (context) => {
			const parsed = parseInput(ConfigSchema, context.body);
			if (!parsed.ok) return parsed.result;
			return ok(await context.app.setConfig(parsed.value));
		},
	},
	{
		method: "POST",
		path: "/admin/scan",
		access: "admin",
		handle: async (context) => {
			const actor = requireActor(context);
			const parsed = parseInput(ScanBodySchema, context.body ?? {});
			if (!parsed.ok) return parsed.result;
			return ok(
				await context.app.scan({
					memberId: actor.memberId,
					providerId: parsed.value.providerId,
				}),
			);
		},
	},
	{
		method: "GET",
		path: "/admin/members",
		access: "admin",
		handle: async (context) => ok(await context.app.listMembers()),
	},
	{
		method: "POST",
		path: "/admin/invites",
		access: "admin",
		handle: async (context) => {
			const parsed = parseInput(InviteInputSchema, context.body);
			if (!parsed.ok) return parsed.result;
			return ok(await context.app.inviteMember(parsed.value));
		},
	},
	{
		method: "GET",
		path: "/admin/validate",
		access: "admin",
		handle: async (context) => ok(context.app.validateWorkspace()),
	},
	{
		method: "GET",
		path: "/admin/providers",
		access: "admin",
		handle: async (context) => ok(context.app.listProviders()),
	},
	{
		method: "POST",
		path: "/admin/providers/:id/test",
		access: "admin",
		handle: async (context) =>
			ok(await context.app.testProvider(context.params["id"] ?? "")),
	},
	{
		method: "GET",
		path: "/admin/filters",
		access: "admin",
		handle: async (context) => ok(context.app.listFilters()),
	},
	{
		method: "POST",
		path: "/admin/filters/:id/check",
		access: "admin",
		handle: async (context) =>
			ok(await context.app.checkFilter(context.params["id"] ?? "")),
	},
];
