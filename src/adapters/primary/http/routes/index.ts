import type { Route } from "../router.js";
import { adminRoutes } from "./admin.js";
import { memberRoutes } from "./member.js";
import { systemRoutes } from "./system.js";

/** Every HTTP route in the adapter. */
export const httpRoutes: Route[] = [
	...systemRoutes,
	...memberRoutes,
	...adminRoutes,
];
