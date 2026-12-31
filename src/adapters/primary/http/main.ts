#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { errorMessage } from "../../../core/errors/message.js";
import type { ApplicationPort } from "../../../core/ports/application.port.js";
import type { Instance } from "../../../core/schemas/instance.js";
import { createApplication } from "../../../bundled.js";
import { readInstance } from "../../secondary/instance.js";
import { resolveRoot } from "../../secondary/workspace.js";
import { installProcessGuards } from "../shared/process.js";
import { devHeaderAuthenticator } from "./auth.js";
import { createKeycloakAuth } from "./keycloak/auth.js";
import { createPush } from "./push.js";
import { httpRoutes } from "./routes/index.js";
import { createHttpServer, type HttpServerOptions } from "./server.js";

const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_PORT = 3000;

async function main(): Promise<void> {
	const root = resolveRoot();
	const application = await createApplication(root, "http");
	const host = process.env["HOUSING_OPS_HTTP_HOST"] ?? DEFAULT_HOST;
	const port = readPort(process.env["HOUSING_OPS_HTTP_PORT"]);
	const publicUrl =
		process.env["HOUSING_OPS_PUBLIC_URL"] ?? `http://${host}:${port}`;
	const push = createPush({
		app: application,
		file: path.join(root, "data", "push.json"),
		publicUrl,
		log: (message) => process.stderr.write(`housing-ops: ${message}\n`),
	});
	const { app } = push;
	const serverOptions = authOptions({
		app,
		instance: readInstance(root),
		publicUrl,
	});
	const defaultWebDir = path.resolve(
		path.dirname(fileURLToPath(import.meta.url)),
		"../../../../web/dist",
	);
	const server = createHttpServer(app, {
		...serverOptions,
		routes: [...httpRoutes, ...push.routes],
		staticDir: process.env["HOUSING_OPS_WEB_DIR"] ?? defaultWebDir,
	});
	push.start();
	server.listen(port, host, () => {
		process.stderr.write(
			`housing-ops http: listening on http://${host}:${port}\n`,
		);
	});
}

/** Keycloak when instance.yml has auth, otherwise an explicit local dev identity. */
function authOptions(input: {
	app: ApplicationPort;
	instance: Instance | null;
	publicUrl: string;
}): HttpServerOptions {
	const log = (message: string) =>
		process.stderr.write(`housing-ops: ${message}\n`);
	const auth = input.instance?.auth;
	if (auth?.issuer !== undefined && auth.clientId !== undefined) {
		const keycloak = createKeycloakAuth({
			issuer: auth.issuer,
			clientId: auth.clientId,
			audience: auth.audience,
			clientSecret: process.env["HOUSING_OPS_CLIENT_SECRET"],
			internalUrl: process.env["HOUSING_OPS_OIDC_INTERNAL_URL"],
			publicUrl: input.publicUrl,
			app: input.app,
			log,
		});
		return { auth: keycloak, authFlow: keycloak, log };
	}
	if (process.env["HOUSING_OPS_DEV_AUTH"] === "1")
		return { auth: devHeaderAuthenticator, log };
	throw new Error(
		"auth is not configured — set instance.yml auth (issuer, clientId), or HOUSING_OPS_DEV_AUTH=1 for local development",
	);
}

function readPort(value: string | undefined): number {
	if (value === undefined || value.length === 0) return DEFAULT_PORT;
	const port = Number(value);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error(`invalid HOUSING_OPS_HTTP_PORT: ${value}`);
	}
	return port;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
	installProcessGuards("housing-ops http");
	await main().catch((error: unknown) => {
		process.stderr.write(`housing-ops http: ${errorMessage(error)}\n`);
		process.exit(1);
	});
}
