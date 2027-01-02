import { areaKeysOf } from "../domain/area-keys.js";
import type { CountryPack } from "../domain/country-pack.js";
import type { SaleInput, SaleRecord } from "../domain/sale.js";
import type { ClockPort } from "../ports/clock.port.js";
import type { OfferStorePort } from "../ports/store.port.js";

/** One request to normalize and store historical sales. */
export interface ImportSalesRequest {
	store: OfferStorePort;
	pack: CountryPack;
	clock: ClockPort;
	sales: SaleInput[];
}

/** The import result: rows saved and total stored sales afterwards. */
export interface ImportSalesResult {
	imported: number;
	total: number;
}

/** Normalizes sale address/area keys through the active country pack, then upserts. */
export async function importSales(
	request: ImportSalesRequest,
): Promise<ImportSalesResult> {
	const { store, pack, clock, sales } = request;
	const importedAt = clock.now();
	const records = sales.map((sale) => toSaleRecord(sale, pack, importedAt));
	const imported = await store.saveSales(records);
	return { imported, total: await store.countSales() };
}

function toSaleRecord(
	input: SaleInput,
	pack: CountryPack,
	importedAt: string,
): SaleRecord {
	const attributes = pack.attributeSchema.parse(input.attributes);
	return {
		id: `${input.source}:${input.sourceId}`,
		source: input.source,
		sourceId: input.sourceId,
		market: input.market,
		price: input.price,
		soldAt: input.soldAt,
		...(input.askingPrice === undefined
			? {}
			: { askingPrice: input.askingPrice }),
		addressKey: pack.addressKey(input.address, attributes),
		areaKeys: areaKeysOf(input.address, attributes, pack),
		...(input.size === undefined ? {} : { size: input.size }),
		layout: input.layout,
		...(input.rooms === undefined ? {} : { rooms: input.rooms }),
		attributes,
		fetchedAt: input.fetchedAt ?? importedAt,
	};
}
