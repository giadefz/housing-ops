import type { StoreFactory } from "../../core/ports/store.port.js";
import { createPostgresStoreFactory } from "./storage/postgres/factory.js";
import { sqliteStoreFactory } from "./storage/sqlite/factory.js";

/** The default datastore adapter. Swap here (or in the composition root) to plug another. */
export const storeFactory: StoreFactory =
	process.env["HOUSING_OPS_DATABASE_URL"] !== undefined &&
	process.env["HOUSING_OPS_DATABASE_URL"].length > 0
		? createPostgresStoreFactory(process.env["HOUSING_OPS_DATABASE_URL"])
		: sqliteStoreFactory;
