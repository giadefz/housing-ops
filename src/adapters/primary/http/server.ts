import crypto from "node:crypto";
import { categoryOf } from "../../../core/errors/codes.js";
import http from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ApplicationPort } from "../../../core/ports/application.port.js";
import { fail } from "../shared/result.js";
import type { Result } from "../shared/result.js";
import type { Actor, Authenticator, AuthFlow } from "./auth.js";
import {
	matchRoute,
	type HttpMethod,
	type Route,
	type RouteMatch,
} from "./router.js";
import { logError } from "../shared/error-log.js";
import { toFailure } from "../shared/failures.js";
import {
	forbidden,
	readJsonBody,
	sendResult,
	unauthenticated,
	validationFailure,
	type ResponseMeta,
} from "./respond.js";
import { httpRoutes } from "./routes/index.js";
import { serveStatic } from "./static.js";

/** What the HTTP server needs besides the application surface. */
export interface HttpServerOptions {
	auth: Authenticator;
	authFlow?: AuthFlow;
	routes?: Route[];
	staticDir?: string;
	log?: (message: string) => void;
}

/** Fixed per-server values every request handler shares. */
interface HttpRuntime {
	app: ApplicationPort;
	auth: Authenticator;
	authFlow?: AuthFlow;
	routes: Route[];
	staticDir?: string;
	log: (message: string) => void;
}

/** The parsed method and URL of one incoming request. */
interface RequestTarget {
	method: string;
	url: URL;
}

/** A route matched to a path, ready for its handler. */
interface MatchedRoute {
	runtime: HttpRuntime;
	request: IncomingMessage;
	target: RequestTarget;
	route: Route;
	params: Record<string, string>;
}

type AccessOutcome =
	| { allowed: true; actor: Actor | null }
	| { allowed: false; result: Result<never> };

type AccessRule = (
	request: IncomingMessage,
	auth: Authenticator,
) => Promise<AccessOutcome>;

const accessRules: Record<Route["access"], AccessRule> = {
	public: async () => ({ allowed: true, actor: null }),
	member: async (request, auth) => {
		const actor = await auth.authenticate(request);
		return actor === null
			? { allowed: false, result: unauthenticated() }
			: { allowed: true, actor };
	},
	admin: async (request, auth) => {
		const actor = await auth.authenticate(request);
		if (actor === null)
			return { allowed: false, result: unauthenticated() };
		if (actor.role !== "admin")
			return { allowed: false, result: forbidden() };
		return { allowed: true, actor };
	},
};

/** Creates a Node HTTP server serving the JSON API over the given application. */
export function createHttpServer(
	app: ApplicationPort,
	options: HttpServerOptions,
): http.Server {
	return http.createServer(createHttpHandler(app, options));
}

/** Builds the request listener for the JSON API. */
export function createHttpHandler(
	app: ApplicationPort,
	options: HttpServerOptions,
): (request: IncomingMessage, response: ServerResponse) => Promise<void> {
	const runtime: HttpRuntime = {
		app,
		auth: options.auth,
		...(options.authFlow === undefined
			? {}
			: { authFlow: options.authFlow }),
		routes: options.routes ?? httpRoutes,
		...(options.staticDir === undefined
			? {}
			: { staticDir: options.staticDir }),
		log: options.log ?? (() => {}),
	};
	const log = runtime.log;
	return async (request, response) => {
		const target = requestTarget(request);
		const meta: ResponseMeta = {
			requestId: crypto.randomUUID(),
			path: target.url.pathname,
		};
		response.setHeader("x-request-id", meta.requestId);
		try {
			await handleRequest(runtime, request, response, target, meta);
		} catch (error) {
			const failure = toFailure(error);
			if (isServerFailure(failure.code))
				logError(
					log,
					"http",
					{
						requestId: meta.requestId,
						method: target.method,
						path: meta.path,
					},
					error,
				);
			sendResult(response, fail(failure), meta);
		}
	};
}

async function handleRequest(
	runtime: HttpRuntime,
	request: IncomingMessage,
	response: ServerResponse,
	target: RequestTarget,
	meta: ResponseMeta,
): Promise<void> {
	if (
		runtime.authFlow !== undefined &&
		(await runtime.authFlow.handle(request, response, target.url, meta))
	)
		return;
	if (
		runtime.staticDir !== undefined &&
		serveStatic(request, response, runtime.staticDir, target.url.pathname)
	)
		return;
	const match = matchRoute(
		runtime.routes,
		target.method,
		target.url.pathname,
	);
	const result = await resultForMatch(runtime, request, target, match);
	if (!result.ok && result.error.code === "INTERNAL_ERROR")
		logError(
			runtime.log ?? (() => {}),
			"http",
			{
				requestId: meta.requestId,
				method: target.method,
				path: meta.path,
			},
			new Error(result.error.message),
		);
	sendResult(response, result, meta);
}

async function resultForMatch(
	runtime: HttpRuntime,
	request: IncomingMessage,
	target: RequestTarget,
	match: RouteMatch,
): Promise<Result<unknown>> {
	if (match.kind === "not-found") return routeNotFound(target);
	if (match.kind === "method-not-allowed")
		return methodNotAllowed(target, match.methods);
	return handleRoute({
		runtime,
		request,
		target,
		route: match.route,
		params: match.params,
	});
}

function requestTarget(request: IncomingMessage): RequestTarget {
	return {
		method: request.method ?? "GET",
		url: new URL(request.url ?? "/", "http://localhost"),
	};
}

function routeNotFound(target: RequestTarget): Result<never> {
	return fail({
		code: "ROUTE_NOT_FOUND",
		message: `no route for ${target.method} ${target.url.pathname}`,
	});
}

function methodNotAllowed(
	target: RequestTarget,
	methods: HttpMethod[],
): Result<never> {
	return fail({
		code: "METHOD_NOT_ALLOWED",
		message: `${target.method} is not allowed on ${target.url.pathname}`,
		hint: `use ${methods.join(", ")}`,
	});
}

async function handleRoute(call: MatchedRoute): Promise<Result<unknown>> {
	const access = await accessRules[call.route.access](
		call.request,
		call.runtime.auth,
	);
	if (!access.allowed) return access.result;
	const body = await bodyFor(call.target.method, call.request);
	if (!body.ok) return validationFailure(body.message);
	return call.route.handle({
		app: call.runtime.app,
		actor: access.actor,
		params: call.params,
		query: call.target.url.searchParams,
		body: body.value,
	});
}

async function bodyFor(
	method: string,
	request: IncomingMessage,
): Promise<{ ok: true; value: unknown } | { ok: false; message: string }> {
	if (method === "GET" || method === "HEAD")
		return { ok: true, value: undefined };
	return readJsonBody(request);
}

function isServerFailure(
	code: import("../../../core/errors/codes.js").FailureCode,
): boolean {
	return (
		categoryOf(code) === "internal" ||
		categoryOf(code) === "upstream" ||
		categoryOf(code) === "unavailable"
	);
}
