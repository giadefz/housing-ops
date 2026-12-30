/** A password-free description of the Postgres target for findings and logs. */
export function databaseLocation(connectionString: string): string {
	try {
		const url = new URL(connectionString);
		const database = url.pathname.replace(/^\//, "");
		const port = url.port.length > 0 ? `:${url.port}` : "";
		const base = `postgres://${url.hostname}${port}`;
		return database.length > 0 ? `${base}/${database}` : base;
	} catch {
		return "postgres";
	}
}
