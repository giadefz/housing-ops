import type { Client } from "pg";
import type {
	ScanBatchWrite,
	StoredPoolEntry,
} from "../../../../core/ports/store.port.js";
import { writeDwelling } from "./dwelling.js";
import type { TableDefinition } from "./migrate.js";
import { inTransaction, writeOffer } from "./offer.js";
import { writePoolEntries } from "./pool.js";
import { writeVerdicts } from "./verdict.js";

/** Applies one scan batch's writes in a single transaction. */
export async function saveScanBatch(
	client: Client,
	runId: string,
	batch: ScanBatchWrite,
): Promise<StoredPoolEntry[]> {
	return inTransaction(client, async () => {
		for (const dwelling of batch.dwellings)
			await writeDwelling(client, dwelling);
		for (const offer of batch.offers) await writeOffer(client, offer);
		await writeVerdicts(client, runId, batch.verdicts);
		return writePoolEntries(client, batch.pool);
	});
}
