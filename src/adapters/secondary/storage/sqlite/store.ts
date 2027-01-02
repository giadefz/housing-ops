import Database from "better-sqlite3";
import type {
	OfferStorePort,
	StoredOfferDetail,
} from "../../../../core/ports/store.port.js";
import { translateStorePort } from "../shared/errors.js";
import { FEED_ORDER_SQL_FUNCTION, feedOrderKey } from "../shared/feed-order.js";
import { listAnalyses, recordAnalysis } from "./analysis.js";
import { readConfig, writeConfig } from "./config.js";
import {
	findDecision,
	findDecisions,
	listDecisionsForOffer,
	listMemberOffers,
	saveDecision,
} from "./decision.js";
import { recordDeadLetter } from "./dead-letter.js";
import {
	findDwellingByAddressKey,
	findDwellingById,
	findDwellingsByAddressKeys,
	saveDwelling,
	toDwelling,
} from "./dwelling.js";
import { loadDigest } from "./digest.js";
import {
	addFeedEntries,
	addToFeed,
	clearFeed,
	clearFeedSync,
	countFeed,
	countUnjudged,
	findFeedEntries,
	findFeedEntry,
	listFeedOffers,
} from "./feed.js";
import {
	deleteFeedCursor,
	deleteFeedCursorSync,
	findFeedCursor,
	saveFeedCursor,
} from "./feed-cursor.js";
import { listInvites, resolveMemberIdentity, saveInvite } from "./identity.js";
import { listInteractions, recordInteraction } from "./interaction.js";
import { listMembers } from "./member.js";
import { readMemberProfile, writeMemberProfile } from "./member-profile.js";
import { hasMarketOutcome, recordMarketOutcome } from "./market-event.js";
import { PRICED_HOMES_SQL, toPricedHome } from "../shared/priced-home-row.js";
import { listMatches } from "./match.js";
import { migrate } from "./migrate.js";
import {
	findOffer,
	findOfferByListing,
	findOffers,
	findOffersByListing,
	saveOffer,
	toStoredOffer,
} from "./offer.js";
import { saveScanBatch } from "./scan-batch.js";
import { addToPool, listPoolBatch } from "./pool.js";
import { countQueue, listQueue } from "./queue.js";
import { finishRun, startRun } from "./run.js";
import { countSales, findSales, saveSales } from "./sale.js";
import { listVerdicts, recordVerdict } from "./verdict.js";

/** Opens a database file, migrating on open. Creates the file when missing. */
export function openStore(databaseFile: string): Database.Database {
	const database = new Database(databaseFile);
	migrate(database);
	database.function(
		FEED_ORDER_SQL_FUNCTION,
		{ deterministic: true },
		(memberId: unknown, offerId: unknown) =>
			feedOrderKey(String(memberId), String(offerId)),
	);
	return database;
}

/** Closes an open store. */
export function closeStore(database: Database.Database): void {
	database.close();
}

/** Binds the per-entity SQLite DAOs to the store port. */
export function createSqliteStore(database: Database.Database): OfferStorePort {
	return translateStorePort({
		saveDwelling: (dwelling) => saveDwelling(database, dwelling),
		findDwellingByAddressKey: (addressKey) =>
			findDwellingByAddressKey(database, addressKey),
		findDwellingById: (id) => findDwellingById(database, id),
		findDwellingsByAddressKeys: (addressKeys) =>
			findDwellingsByAddressKeys(database, addressKeys),
		saveOffer: (offer) => saveOffer(database, offer),
		findOffersByListing: (provider, listingIds) =>
			findOffersByListing(database, provider, listingIds),
		saveScanBatch: async (runId, batch) =>
			saveScanBatch(database, runId, batch),
		readConfig: async () => readConfig(database),
		writeConfig: (config) => writeConfig(database, config),
		readMemberProfile: async (memberId) =>
			readMemberProfile(database, memberId),
		writeMemberProfile: (memberId, profile) =>
			writeMemberProfile(database, memberId, profile),
		listMembers: async () => listMembers(database),
		resolveMemberIdentity: (identity, createdAt) =>
			resolveMemberIdentity(database, identity, createdAt),
		saveInvite: (invite) => saveInvite(database, invite),
		listInvites: () => listInvites(database),
		addToPool: (offerId, enteredAt) =>
			addToPool(database, offerId, enteredAt),
		addToFeed: (entry) => addToFeed(database, entry),
		addFeedEntries: (entries) => addFeedEntries(database, entries),
		findFeedEntry: async (memberId, offerId) =>
			findFeedEntry(database, memberId, offerId),
		findFeedEntries: async (memberId, offerIds) =>
			findFeedEntries(database, memberId, offerIds),
		listFeedOffers: async (memberId, limit) =>
			listFeedOffers(database, memberId, limit),
		findFeedCursor: async (memberId) => findFeedCursor(database, memberId),
		saveFeedCursor: (cursor) => saveFeedCursor(database, cursor),
		deleteFeedCursor: async (memberId) =>
			deleteFeedCursor(database, memberId),
		listPoolBatch: (query) => listPoolBatch(database, query),
		countFeed: async (memberId) => countFeed(database, memberId),
		countUnjudged: async (memberId) => countUnjudged(database, memberId),
		clearFeed: async (memberId) => clearFeed(database, memberId),
		resetFeed: async (memberId) => resetFeed(database, memberId),
		findOffer: (id) => findOffer(database, id),
		findOffers: (ids) => findOffers(database, ids),
		findOfferByListing: (provider, listingId) =>
			findOfferByListing(database, provider, listingId),
		findDecision: async (memberId, offerId) =>
			findDecision(database, memberId, offerId),
		findDecisions: async (memberId, offerIds) =>
			findDecisions(database, memberId, offerIds),
		listDecisionsForOffer: async (offerId) =>
			listDecisionsForOffer(database, offerId),
		saveDecision: (decision) => saveDecision(database, decision),
		listMemberOffers: (memberId, query) =>
			listMemberOffers(database, memberId, query),
		recordVerdict: (offerId, runId, verdict) =>
			recordVerdict(database, offerId, runId, verdict),
		listVerdicts: async (offerId) => listVerdicts(database, offerId),
		recordAnalysis: (analysis) => recordAnalysis(database, analysis),
		listAnalyses: async (memberId, offerId) =>
			listAnalyses(database, memberId, offerId),
		recordInteraction: (interaction) =>
			recordInteraction(database, interaction),
		listInteractions: async (memberId, offerId) =>
			listInteractions(database, memberId, offerId),
		listQueue: async (memberId, query) =>
			listQueue(database, memberId, query),
		countQueue: async (memberId, view) =>
			countQueue(database, memberId, view),
		listPricedHomes: async () =>
			database.prepare(PRICED_HOMES_SQL).all().map(toPricedHome),
		listMatches: async (memberId) => listMatches(database, memberId),
		loadDigest: async (memberId) => loadDigest(database, memberId),
		listStoredOffers: async (limit) => listStoredOffers(database, limit),
		startRun: (provider) => startRun(database, provider),
		finishRun: (runId, stats) => finishRun(database, runId, stats),
		recordDeadLetter: async (entry) => {
			recordDeadLetter(database, entry);
		},
		recordMarketOutcome: async (command) =>
			recordMarketOutcome(database, command),
		hasMarketOutcome: async (offerId) =>
			hasMarketOutcome(database, offerId),
		saveSales: async (sales) => saveSales(database, sales),
		findSales: async (query) => findSales(database, query),
		countSales: async () => countSales(database),
	});
}

interface StoredOfferRow {
	id: string;
	dwelling_id: string;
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
	ORDER BY o.fetched_at DESC, o.id DESC LIMIT ?`;

async function listStoredOffers(
	database: Database.Database,
	limit: number,
): Promise<StoredOfferDetail[]> {
	const rows = database
		.prepare(STORED_OFFER_SQL)
		.all(limit) as unknown[] as StoredOfferRow[];
	return rows.map((row) => ({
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
	}));
}

async function resetFeed(
	database: Database.Database,
	memberId: string,
): Promise<void> {
	const reset = database.transaction(() => {
		clearFeedSync(database, memberId);
		deleteFeedCursorSync(database, memberId);
	});
	reset();
}
