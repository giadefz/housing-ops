import {
	InteractionInputSchema,
	ProfileGetSchema,
	ProfileSetSchema,
	PublishInputSchema,
	QueueInputSchema,
	VerdictInputSchema,
} from "../../../../core/schemas/requests.js";
import { ok } from "../../shared/result.js";
import type { Route } from "../router.js";
import { parseInput, requireActor } from "./parse.js";

function queueInput(query: URLSearchParams): unknown {
	const status = query.get("status");
	const limit = query.get("limit");
	return {
		...(status === null ? {} : { status }),
		...(limit === null ? {} : { limit: Number(limit) }),
	};
}

function profileGetInput(query: URLSearchParams): unknown {
	const path = query.get("path");
	return path === null ? {} : { path };
}

function offerIdOf(params: Record<string, string>): string {
	return params["id"] ?? "";
}

/** Routes scoped to the authenticated member. */
export const memberRoutes: Route[] = [
	{
		method: "GET",
		path: "/me/profile",
		access: "member",
		handle: async (context) => {
			const actor = requireActor(context);
			const parsed = parseInput(
				ProfileGetSchema,
				profileGetInput(context.query),
			);
			if (!parsed.ok) return parsed.result;
			return ok(
				await context.app.getProfile({
					memberId: actor.memberId,
					path: parsed.value.path,
				}),
			);
		},
	},
	{
		method: "PUT",
		path: "/me/profile",
		access: "member",
		handle: async (context) => {
			const actor = requireActor(context);
			const parsed = parseInput(ProfileSetSchema, context.body);
			if (!parsed.ok) return parsed.result;
			return ok(
				await context.app.setProfile({
					memberId: actor.memberId,
					path: parsed.value.path,
					value: parsed.value.value,
				}),
			);
		},
	},
	{
		method: "GET",
		path: "/me/feed",
		access: "member",
		handle: async (context) =>
			ok(
				await context.app.getFeedStatus({
					memberId: requireActor(context).memberId,
				}),
			),
	},
	{
		method: "POST",
		path: "/me/feed/fill",
		access: "member",
		handle: async (context) =>
			ok(
				await context.app.fillFeed({
					memberId: requireActor(context).memberId,
				}),
			),
	},
	{
		method: "DELETE",
		path: "/me/feed",
		access: "member",
		handle: async (context) =>
			ok(
				await context.app.emptyFeed({
					memberId: requireActor(context).memberId,
				}),
			),
	},
	{
		method: "GET",
		path: "/me/queue",
		access: "member",
		handle: async (context) => {
			const parsed = parseInput(
				QueueInputSchema,
				queueInput(context.query),
			);
			if (!parsed.ok) return parsed.result;
			return ok(
				await context.app.listQueue({
					memberId: requireActor(context).memberId,
					queue: parsed.value,
				}),
			);
		},
	},
	{
		method: "GET",
		path: "/me/offers/:id",
		access: "member",
		handle: async (context) =>
			ok(
				await context.app.getOffer({
					memberId: requireActor(context).memberId,
					offerId: offerIdOf(context.params),
				}),
			),
	},
	{
		method: "POST",
		path: "/me/offers/:id/verdict",
		access: "member",
		handle: async (context) => {
			const actor = requireActor(context);
			const parsed = parseInput(VerdictInputSchema, context.body);
			if (!parsed.ok) return parsed.result;
			return ok(
				await context.app.setVerdict({
					memberId: actor.memberId,
					offerId: offerIdOf(context.params),
					verdict: parsed.value,
				}),
			);
		},
	},
	{
		method: "POST",
		path: "/me/offers/:id/interactions",
		access: "member",
		handle: async (context) => {
			const actor = requireActor(context);
			const parsed = parseInput(InteractionInputSchema, context.body);
			if (!parsed.ok) return parsed.result;
			return ok(
				await context.app.interact({
					memberId: actor.memberId,
					offerId: offerIdOf(context.params),
					interaction: parsed.value,
				}),
			);
		},
	},
	{
		method: "GET",
		path: "/me/digest",
		access: "member",
		handle: async (context) =>
			ok(
				await context.app.getDigest({
					memberId: requireActor(context).memberId,
				}),
			),
	},
	{
		method: "POST",
		path: "/me/publish-now",
		access: "member",
		handle: async (context) => {
			const actor = requireActor(context);
			const parsed = parseInput(PublishInputSchema, context.body ?? {});
			if (!parsed.ok) return parsed.result;
			return ok(
				await context.app.publishNow({
					memberId: actor.memberId,
					publish: parsed.value,
				}),
			);
		},
	},
];
