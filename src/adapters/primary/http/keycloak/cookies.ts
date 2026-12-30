/** Parses one cookie value from a Cookie header. Null when absent. */
export function readCookie(
	header: string | undefined,
	name: string,
): string | null {
	if (header === undefined) return null;
	for (const part of header.split(";")) {
		const [key, ...rest] = part.trim().split("=");
		if (key !== name) continue;
		return rest.join("=");
	}
	return null;
}

/** Builds a Set-Cookie value for a session cookie. */
export function sessionCookie(
	name: string,
	value: string,
	options: { maxAgeSeconds: number; secure: boolean },
): string {
	const parts = [
		`${name}=${value}`,
		"Path=/",
		"HttpOnly",
		"SameSite=Lax",
		`Max-Age=${options.maxAgeSeconds}`,
	];
	if (options.secure) parts.push("Secure");
	return parts.join("; ");
}

/** Builds a Set-Cookie value that clears a session cookie. */
export function clearSessionCookie(name: string, secure: boolean): string {
	const parts = [
		`${name}=`,
		"Path=/",
		"HttpOnly",
		"SameSite=Lax",
		"Max-Age=0",
	];
	if (secure) parts.push("Secure");
	return parts.join("; ");
}
