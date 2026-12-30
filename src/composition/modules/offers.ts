import { buildFilterStages } from "../../adapters/secondary/filters/registry.js";
import type { OffersPort } from "../../core/ports/application.port.js";
import {
	emptyFeed,
	fillFeed,
	getFeedStatus,
} from "../../core/services/feed.service.js";
import { listMatches } from "../../core/services/match.service.js";
import { getOffer } from "../../core/services/offer.service.js";
import { listQueue } from "../../core/services/queue.service.js";
import { memberProfile, withStore } from "../store.js";
import type { Wiring } from "../types.js";

/** Offer reads, the member's feed, and their matches. */
export function offersModule(wiring: Wiring): OffersPort {
	const { root, storeFactory, events, filters, runtime, pack } = wiring;
	return {
		getOffer: (input) =>
			withStore(storeFactory, root, (store) =>
				getOffer(store, input.memberId, input.offerId),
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
