export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Who may call a route. */
export type RouteAccess = "public" | "member" | "admin";

/** Everything a route handler receives after auth and body parsing. */
export interface RouteContext {
	app: import("../../../core/ports/application.port.js").ApplicationPort;
	actor: import("./auth.js").Actor | null;
	params: Record<string, string>;
	query: URLSearchParams;
	body: unknown;
}

/** A registered route: method, path pattern, access level, and handler. */
export interface Route {
	method: HttpMethod;
	path: string;
	access: RouteAccess;
	handle: (
		context: RouteContext,
	) => Promise<import("../shared/result.js").Result<unknown>>;
}

/** The result of matching a request against the route table. */
export type RouteMatch =
	| { kind: "matched"; route: Route; params: Record<string, string> }
	| { kind: "method-not-allowed"; methods: HttpMethod[] }
	| { kind: "not-found" };

/** Matches a method and pathname against the route table. */
export function matchRoute(
	routes: Route[],
	method: string,
	pathname: string,
): RouteMatch {
	const segments = pathSegments(pathname);
	const allowed: HttpMethod[] = [];
	for (const route of routes) {
		const params = matchPath(route.path, segments);
		if (params === null) continue;
		if (route.method === method) return { kind: "matched", route, params };
		allowed.push(route.method);
	}
	if (allowed.length > 0)
		return { kind: "method-not-allowed", methods: allowed };
	return { kind: "not-found" };
}

function pathSegments(pathname: string): string[] {
	return pathname.split("/").filter((segment) => segment.length > 0);
}

function matchPath(
	pattern: string,
	segments: string[],
): Record<string, string> | null {
	const expected = pathSegments(pattern);
	if (expected.length !== segments.length) return null;
	const params: Record<string, string> = {};
	for (let index = 0; index < expected.length; index += 1) {
		const part = expected[index] ?? "";
		const actual = segments[index] ?? "";
		if (part.startsWith(":")) {
			params[part.slice(1)] = decodeSegment(actual);
			continue;
		}
		if (part !== actual) return null;
	}
	return params;
}

function decodeSegment(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}
