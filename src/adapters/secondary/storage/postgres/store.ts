import type { Client } from "pg";
import type {
	OfferStorePort,
	StoredOfferDetail,
} from "../../../../core/ports/store.port.js";
import { toDwelling } from "../shared/dwelling-row.js";
import { toStoredOffer } from "../shared/offer-row.js";
import { translateStorePort } from "../shared/errors.js";
import { listAnalyses, recordAnalysis } from "./analysis.js";
import { readConfig, writeConfig } from "./config.js";
import { recordDeadLetter } from "./dead-letter.js";
import {
	findDecision,
	findDecisions,
	listDecisionsForOffer,
	listMemberOffers,
	saveDecision,
} from "./decision.js";
import { loadDigest } from "./digest.js";
import {
	findDwellingByAddressKey,
	findDwellingById,
	findDwellingsByAddressKeys,
	saveDwelling,
} from "./dwelling.js";
import {
	addFeedEntries,
	addToFeed,
	clearFeed,
	countFeed,
	countUnjudged,
	findFeedEntries,
	findFeedEntry,
	listFeedOffers,
} from "./feed.js";
import {
	deleteFeedCursor,
	findFeedCursor,
	saveFeedCursor,
} from "./feed-cursor.js";
import { listInvites, resolveMemberIdentity, saveInvite } from "./identity.js";
import { listInteractions, recordInteraction } from "./interaction.js";
import { hasMarketOutcome, recordMarketOutcome } from "./market-event.js";
import { PRICED_HOMES_SQL, toPricedHome } from "../shared/priced-home-row.js";
import { listMatches } from "./match.js";
import { listMembers } from "./member.js";
import { readMemberProfile, writeMemberProfile } from "./member-profile.js";
import {
	findOffer,
	findOfferByListing,
	findOffers,
	findOffersByListing,
	inTransaction,
	saveOffer,
} from "./offer.js";
import { addToPool, listPoolBatch } from "./pool.js";
import { countQueue, listQueue } from "./queue.js";
import { finishRun, startRun } from "./run.js";
import { countSales, findSales, saveSales } from "./sale.js";
import { saveScanBatch } from "./scan-batch.js";
import { listVerdicts, recordVerdict } from "./verdict.js";
import { rows, one } from "./batch.js";

/** Binds the per-entity Postgres DAOs to the store port. */
export function createPostgresStore(client: Client): OfferStorePort {
	return translateStorePort({
		saveDwelling: (dwelling) => saveDwelling(client, dwelling),
		findDwellingByAddressKey: (addressKey) =>
			findDwellingByAddressKey(client, addressKey),
		findDwellingById: (id) => findDwellingById(client, id),
		findDwellingsByAddressKeys: (addressKeys) =>
			findDwellingsByAddressKeys(client, addressKeys),
		saveOffer: (offer) => saveOffer(client, offer),
		findOffersByListing: (provider, listingIds) =>
			findOffersByListing(client, provider, listingIds),
		saveScanBatch: (runId, batch) => saveScanBatch(client, runId, batch),
		readConfig: () => readConfig(client),
		writeConfig: (config) => writeConfig(client, config),
		readMemberProfile: (memberId) => readMemberProfile(client, memberId),
		writeMemberProfile: (memberId, profile) =>
			writeMemberProfile(client, memberId, profile),
		listMembers: () => listMembers(client),
		resolveMemberIdentity: (identity, createdAt) =>
			resolveMemberIdentity(client, identity, createdAt),
		saveInvite: (invite) => saveInvite(client, invite),
		listInvites: () => listInvites(client),
		addToPool: (offerId, enteredAt) =>
			addToPool(client, offerId, enteredAt),
		addToFeed: (entry) => addToFeed(client, entry),
		addFeedEntries: (entries) => addFeedEntries(client, entries),
		findFeedEntry: (memberId, offerId) =>
			findFeedEntry(client, memberId, offerId),
		findFeedEntries: (memberId, offerIds) =>
			findFeedEntries(client, memberId, offerIds),
		listFeedOffers: (memberId, limit) =>
			listFeedOffers(client, memberId, limit),
		findFeedCursor: (memberId) => findFeedCursor(client, memberId),
		saveFeedCursor: (cursor) => saveFeedCursor(client, cursor),
		deleteFeedCursor: (memberId) => deleteFeedCursor(client, memberId),
		listPoolBatch: (query) => listPoolBatch(client, query),
		countFeed: (memberId) => countFeed(client, memberId),
		countUnjudged: (memberId) => countUnjudged(client, memberId),
		clearFeed: (memberId) => clearFeed(client, memberId),
		resetFeed: (memberId) =>
			inTransaction(client, async () => {
				await clearFeed(client, memberId);
				await deleteFeedCursor(client, memberId);
			}),
		findOffer: (id) => findOffer(client, id),
		findOffers: (ids) => findOffers(client, ids),
		findOfferByListing: (provider, listingId) =>
			findOfferByListing(client, provider, listingId),
		findDecision: (memberId, offerId) =>
			findDecision(client, memberId, offerId),
		findDecisions: (memberId, offerIds) =>
			findDecisions(client, memberId, offerIds),
		listDecisionsForOffer: (offerId) =>
			listDecisionsForOffer(client, offerId),
		saveDecision: (decision) => saveDecision(client, decision),
		listMemberOffers: (memberId, query) =>
			listMemberOffers(client, memberId, query),
		recordVerdict: async (offerId, runId, verdict) => {
			await recordVerdict(client, offerId, runId, verdict);
		},
		listVerdicts: (offerId) => listVerdicts(client, offerId),
		recordAnalysis: (analysis) => recordAnalysis(client, analysis),
		listAnalyses: (memberId, offerId) =>
			listAnalyses(client, memberId, offerId),
		recordInteraction: (interaction) =>
			recordInteraction(client, interaction),
		listInteractions: (memberId, offerId) =>
			listInteractions(client, memberId, offerId),
		listQueue: (memberId, query) => listQueue(client, memberId, query),
		countQueue: (memberId, view) => countQueue(client, memberId, view),
		listPricedHomes: async () =>
			(await rows(client, PRICED_HOMES_SQL)).map(toPricedHome),
		listMatches: (memberId) => listMatches(client, memberId),
		loadDigest: (memberId) => loadDigest(client, memberId),
		listStoredOffers: (limit) => listStoredOffers(client, limit),
		startRun: (provider) => startRun(client, provider),
		finishRun: (runId, stats) => finishRun(client, runId, stats),
		recordDeadLetter: async (entry) => {
			await recordDeadLetter(client, entry);
		},
		recordMarketOutcome: (command) => recordMarketOutcome(client, command),
		hasMarketOutcome: (offerId) => hasMarketOutcome(client, offerId),
		saveSales: (sales) => saveSales(client, sales),
		findSales: (query) => findSales(client, query),
		countSales: () => countSales(client),
	});
}

interface StoredOfferRow {
	id: string;
	dwelling_id: string;
	provider: string;
	listing_id: string;
	url: string;
	market: string;
	price: string;
	images: string;
	description: string;
	posted_at: string | null;
	fetched_at: string;
	d_id: string;
	d_address_key: string;
	d_address: string;
	d_size: string | null;
	d_rooms: string | null;
	d_layout: string;
	d_year_built: number | null;
	d_floor: number | null;
	d_floors_total: number | null;
	d_attributes: string;
}

const STORED_OFFER_SQL = `SELECT o.id AS id, o.dwelling_id AS dwelling_id,
	o.provider AS provider, o.listing_id AS listing_id, o.url AS url,
	o.market AS market, o.price AS price, o.images AS images,
	o.description AS description, o.posted_at AS posted_at,
	o.fetched_at AS fetched_at,
	d.id AS d_id, d.address_key AS d_address_key, d.address AS d_address,
	d.size AS d_size, d.rooms AS d_rooms, d.layout AS d_layout,
	d.year_built AS d_year_built, d.floor AS d_floor,
	d.floors_total AS d_floors_total, d.attributes AS d_attributes
	FROM offers o JOIN dwellings d ON d.id = o.dwelling_id
	ORDER BY o.fetched_at DESC, o.id DESC LIMIT $1`;

async function listStoredOffers(
	client: Client,
	limit: number,
): Promise<StoredOfferDetail[]> {
	const records = await rows(client, STORED_OFFER_SQL, [limit]);
	return records.map((record) => {
		const row = record as unknown as StoredOfferRow;
		return {
			offer: toStoredOffer(row),
			dwelling: toDwelling({
				id: row.d_id,
				address_key: row.d_address_key,
				address: row.d_address,
				size: row.d_size,
				rooms: row.d_rooms,
				layout: row.d_layout,
				year_built: row.d_year_built,
				floor: row.d_floor,
				floors_total: row.d_floors_total,
				attributes: row.d_attributes,
			}),
		};
	});
}
