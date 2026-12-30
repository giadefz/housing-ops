import type Database from "better-sqlite3";
import type {
	ScanBatchWrite,
	StoredPoolEntry,
} from "../../../../core/ports/store.port.js";
import { writeDwelling } from "./dwelling.js";
import { writeOffer } from "./offer.js";
import { writePoolEntries } from "./pool.js";
import { writeVerdicts } from "./verdict.js";

/** Applies one scan batch's writes in a single transaction. */
export function saveScanBatch(
	database: Database.Database,
	runId: string,
	batch: ScanBatchWrite,
): StoredPoolEntry[] {
	const save = database.transaction(() => {
		for (const dwelling of batch.dwellings)
			writeDwelling(database, dwelling);
		for (const offer of batch.offers) writeOffer(database, offer);
		writeVerdicts(database, runId, batch.verdicts);
		return writePoolEntries(database, batch.pool);
	});
	return save();
}
