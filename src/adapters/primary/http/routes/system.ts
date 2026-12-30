import { ok } from "../../shared/result.js";
import type { Route } from "../router.js";

/** Public liveness and version routes. */
export const systemRoutes: Route[] = [
	{
		method: "GET",
		path: "/health",
		access: "public",
		handle: async () => ok({ status: "ok" }),
	},
	{
		method: "GET",
		path: "/version",
		access: "public",
		handle: async (context) => ok(context.app.getVersion()),
	},
];
