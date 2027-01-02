import { AnalyseInputSchema } from "../../../../core/schemas/agent.js";
import { ProfileSchema } from "../../../../core/schemas/profile.js";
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
import { requireActor, respond } from "./parse.js";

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
		handle: (context) =>
			respond(ProfileGetSchema, profileGetInput(context.query), (input) =>
				context.app.getProfile({
					memberId: requireActor(context).memberId,
					path: input.path,
				}),
			),
	},
	{
		method: "POST",
		path: "/me/profile",
		access: "member",
		handle: (context) =>
			respond(ProfileSchema, context.body, (profile) =>
				context.app.createProfile({
					memberId: requireActor(context).memberId,
					profile,
				}),
			),
	},
	{
		method: "PUT",
		path: "/me/profile",
		access: "member",
		handle: (context) =>
			respond(ProfileSetSchema, context.body, (input) =>
				context.app.setProfile({
					memberId: requireActor(context).memberId,
					path: input.path,
					value: input.value,
				}),
			),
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
		handle: (context) =>
			respond(QueueInputSchema, queueInput(context.query), (queue) =>
				context.app.listQueue({
					memberId: requireActor(context).memberId,
					queue,
				}),
			),
	},
	{
		method: "GET",
		path: "/me/matches",
		access: "member",
		handle: async (context) =>
			ok(
				await context.app.listMatches({
					memberId: requireActor(context).memberId,
				}),
			),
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
		handle: (context) =>
			respond(VerdictInputSchema, context.body, (verdict) =>
				context.app.setVerdict({
					memberId: requireActor(context).memberId,
					offerId: offerIdOf(context.params),
					verdict,
				}),
			),
	},
	{
		method: "POST",
		path: "/me/offers/:id/analyse",
		access: "member",
		handle: (context) =>
			respond(AnalyseInputSchema, context.body ?? {}, ({ force }) =>
				context.app.analyseOffer({
					memberId: requireActor(context).memberId,
					offerId: offerIdOf(context.params),
					force,
				}),
			),
	},
	{
		method: "POST",
		path: "/me/offers/:id/interactions",
		access: "member",
		handle: (context) =>
			respond(InteractionInputSchema, context.body, (interaction) =>
				context.app.interact({
					memberId: requireActor(context).memberId,
					offerId: offerIdOf(context.params),
					interaction,
				}),
			),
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
		handle: (context) =>
			respond(PublishInputSchema, context.body ?? {}, (publish) =>
				context.app.publishNow({
					memberId: requireActor(context).memberId,
					publish,
				}),
			),
	},
];
