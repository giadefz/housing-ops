#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { errorMessage } from "../../../core/errors/message.js";
import { createApplication } from "../../../bundled.js";
import { resolveRoot } from "../../secondary/workspace.js";
import { devHeaderAuthenticator } from "./auth.js";
import { createHttpServer } from "./server.js";

const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_PORT = 3000;

async function main(): Promise<void> {
	if (process.env["HOUSING_OPS_DEV_AUTH"] !== "1") {
		process.stderr.write(
			"housing-ops http: auth is not configured — set HOUSING_OPS_DEV_AUTH=1 for local development\n",
		);
		process.exit(1);
	}
	const root = resolveRoot();
	const app = await createApplication(root, "http");
	const host = process.env["HOUSING_OPS_HTTP_HOST"] ?? DEFAULT_HOST;
	const port = readPort(process.env["HOUSING_OPS_HTTP_PORT"]);
	const server = createHttpServer(app, {
		auth: devHeaderAuthenticator,
		log: (message) => process.stderr.write(`housing-ops: ${message}\n`),
	});
	server.listen(port, host, () => {
		process.stderr.write(
			`housing-ops http: listening on http://${host}:${port}\n`,
		);
	});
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
	await main().catch((error: unknown) => {
		process.stderr.write(`housing-ops http: ${errorMessage(error)}\n`);
		process.exit(1);
	});
}
