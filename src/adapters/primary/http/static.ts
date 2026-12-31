import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";

const MIME_TYPES: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".webmanifest": "application/manifest+json; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".ico": "image/x-icon",
	".woff2": "font/woff2",
	".map": "application/json; charset=utf-8",
};

const API_PREFIXES = ["/me", "/admin", "/auth", "/health", "/version"];

/** True when the path belongs to the JSON API, never to the static app. */
function isApiPath(pathname: string): boolean {
	return API_PREFIXES.some(
		(prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
	);
}

/** Serves a built static file or the SPA index; false when the path is an API path or missing. */
export function serveStatic(
	request: IncomingMessage,
	response: ServerResponse,
	staticDir: string,
	pathname: string,
): boolean {
	if (request.method !== "GET" && request.method !== "HEAD") return false;
	if (isApiPath(pathname)) return false;
	const root = path.resolve(staticDir);
	if (!fs.existsSync(root)) return false;
	const candidate = safePath(root, pathname);
	if (candidate === null) return false;
	const file = fileOrIndex(root, candidate, pathname);
	if (file === null) return false;
	sendFile(request, response, root, file);
	return true;
}

function safePath(root: string, pathname: string): string | null {
	let decoded: string;
	try {
		decoded = decodeURIComponent(pathname);
	} catch {
		return null;
	}
	if (decoded.includes("\0")) return null;
	const candidate = path.resolve(root, `.${decoded}`);
	if (candidate !== root && !candidate.startsWith(`${root}${path.sep}`))
		return null;
	return candidate;
}

function fileOrIndex(
	root: string,
	candidate: string,
	pathname: string,
): string | null {
	if (isFile(candidate)) return candidate;
	const index = path.join(root, "index.html");
	if (pathname === "/" || !path.extname(pathname)) {
		return isFile(index) ? index : null;
	}
	return null;
}

function isFile(file: string): boolean {
	try {
		return fs.statSync(file).isFile();
	} catch {
		return false;
	}
}

function sendFile(
	request: IncomingMessage,
	response: ServerResponse,
	root: string,
	file: string,
): void {
	const relative = path.relative(root, file);
	const data = fs.readFileSync(file);
	const headers: Record<string, string | number> = {
		"content-type":
			MIME_TYPES[path.extname(file).toLowerCase()] ??
			"application/octet-stream",
		"content-length": data.length,
		"cache-control": relative.startsWith(`assets${path.sep}`)
			? "public, max-age=31536000, immutable"
			: "no-cache",
	};
	response.writeHead(200, headers);
	if (request.method === "HEAD") response.end();
	else response.end(data);
}
