import type { SalesPort } from "../../core/ports/application.port.js";
import { importSales } from "../../core/services/sales.service.js";
import { withStore } from "../store.js";
import type { Wiring } from "../types.js";

/** Historical sale imports: normalize location keys through the pack and store. */
export function salesModule(wiring: Wiring): SalesPort {
	const { root, storeFactory, pack, clock } = wiring;
	return {
		importSales: (input) =>
			withStore(storeFactory, root, (store) =>
				importSales({
					store,
					pack,
					clock,
					sales: input.sales,
				}),
			),
	};
}
