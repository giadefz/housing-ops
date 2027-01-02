import { buildFilterStages } from "../../adapters/secondary/filters/registry.js";
import type { OffersPort } from "../../core/ports/application.port.js";
import {
	emptyFeed,
	fillFeed,
	getFeedStatus,
} from "../../core/services/feed.service.js";
import {
	areaMedians,
	compareWithArea,
	type AreaMedians,
} from "../../core/domain/area-price.js";
import type { CountryPack } from "../../core/domain/country-pack.js";
import type { OfferStorePort } from "../../core/ports/store.port.js";
import { listMatches } from "../../core/services/match.service.js";
import { getOffer } from "../../core/services/offer.service.js";
import { estimateOfferSalePrice } from "../../core/services/sale-estimate.service.js";
import { listQueue } from "../../core/services/queue.service.js";
import { memberProfile, withStore } from "../store.js";
import type { Wiring } from "../types.js";

/** Offer reads, the member's feed, and their matches. */
export function offersModule(wiring: Wiring): OffersPort {
	const { root, storeFactory, events, filters, runtime, pack, clock } =
		wiring;
	const medians = keptMedians(pack);
	return {
		getOffer: (input) =>
			withStore(storeFactory, root, (store) =>
				getOffer(store, input.memberId, input.offerId).then(
					async (detail) => {
						const areaPrice = compareWithArea(
							{ ...detail.offer, ...detail.dwelling },
							await medians(store),
							pack,
						);
						const saleEstimate = await estimateOfferSalePrice({
							history: store,
							pack,
							clock,
							offer: detail.offer,
							dwelling: detail.dwelling,
						});
						return {
							...detail,
							...(areaPrice === undefined ? {} : { areaPrice }),
							...(saleEstimate === undefined
								? {}
								: { saleEstimate }),
						};
					},
				),
			),
		listQueue: (input) =>
			withStore(storeFactory, root, (store) =>
				listQueue({
					store,
					memberId: input.memberId,
					input: input.queue,
				}),
			),
		listMatches: (input) =>
			withStore(storeFactory, root, (store) =>
				listMatches({ store, memberId: input.memberId }),
			),
		getFeedStatus: (input) =>
			withStore(storeFactory, root, (store) =>
				getFeedStatus({ store, memberId: input.memberId }),
			),
		fillFeed: (input) =>
			withStore(storeFactory, root, async (store) =>
				fillFeed({
					store,
					events,
					profile: await memberProfile(store, input.memberId),
					filters: buildFilterStages(
						runtime.pipelineText,
						pack.code,
						filters,
					),
					memberId: input.memberId,
				}),
			),
		emptyFeed: (input) =>
			withStore(storeFactory, root, (store) =>
				emptyFeed({ store, memberId: input.memberId }),
			),
	};
}

/** Reading every home for each one that is opened would be a waste: areas move slowly. */
const MEDIANS_KEPT_MS = 24 * 60 * 60 * 1000;

function keptMedians(
	pack: CountryPack,
): (store: OfferStorePort) => Promise<AreaMedians> {
	let kept: { until: number; medians: AreaMedians } | undefined;
	return async (store) => {
		// Nothing known yet, before the first scan, is not worth keeping for a day.
		if (!kept?.medians.size || kept.until < Date.now())
			kept = {
				medians: areaMedians(await store.listPricedHomes(), pack),
				until: Date.now() + MEDIANS_KEPT_MS,
			};
		return kept.medians;
	};
}
