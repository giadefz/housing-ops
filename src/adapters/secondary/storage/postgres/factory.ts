import { Client } from "pg";
import { StoreNotInitializedError } from "../../../../core/errors/storage.js";
import type {
	StoreDescription,
	StoreFactory,
	StoreHandle,
} from "../../../../core/ports/store.port.js";
import { databaseLocation } from "./location.js";
import { migrate, readSchemaVersion, SCHEMA_VERSION } from "./migrate.js";
import { createPostgresStore } from "./store.js";

/** Builds a store factory bound to one Postgres connection string. */
export function createPostgresStoreFactory(
	connectionString: string,
): StoreFactory {
	const location = databaseLocation(connectionString);
	return {
		targetSchemaVersion: SCHEMA_VERSION,
		async open(): Promise<StoreHandle> {
			const client = await connect(connectionString);
			try {
				const version = await readSchemaVersion(client);
				if (version === null)
					throw new StoreNotInitializedError(location);
				await migrate(client);
				return {
					store: createPostgresStore(client),
					close: () => {
						void client.end().catch(() => {});
					},
				};
			} catch (error) {
				await client.end().catch(() => {});
				throw error;
			}
		},
		async describe(): Promise<StoreDescription> {
			const client = await connect(connectionString);
			try {
				return {
					location,
					schemaVersion: await readSchemaVersion(client),
				};
			} finally {
				await client.end();
			}
		},
		async init(): Promise<StoreDescription> {
			const client = await connect(connectionString);
			try {
				await migrate(client);
				return { location, schemaVersion: SCHEMA_VERSION };
			} finally {
				await client.end();
			}
		},
	};
}

async function connect(connectionString: string): Promise<Client> {
	const client = new Client({ connectionString });
	await client.connect();
	return client;
}
