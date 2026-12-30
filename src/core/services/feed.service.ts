import type { FeedCursor, FeedEntry } from "../domain/feed.js";
import type { Offer, OfferFacts } from "../domain/offer.js";
import type { FeedFillResult, FeedStatus } from "../ports/application.port.js";
import type { EventBus } from "../ports/event-bus.port.js";
import type { OfferStorePort, PoolCandidate } from "../ports/store.port.js";
import {
	DEFAULT_FEED_BATCH,
	DEFAULT_FEED_TARGET,
	type Profile,
} from "../schemas/profile.js";
import { runFilters, type FilterStage } from "./pipeline.service.js";

/** One request to fill a member's feed from the pool. */
export interface FillFeedRequest {
	store: OfferStorePort;
	events: EventBus;
	profile: Profile;
	filters: FilterStage[];
	memberId: string;
}

/** One request to read or clear a member's feed. */
export interface FeedStatusRequest {
	store: OfferStorePort;
	memberId: string;
}

interface FillSettings {
	target: number;
	batch: number;
}

/** Reads the feed target and batch size, falling back to the defaults. */
function feedSettings(profile: Profile): FillSettings {
	return {
		target: profile.feed?.target ?? DEFAULT_FEED_TARGET,
		batch: profile.feed?.batch ?? DEFAULT_FEED_BATCH,
	};
}

/** Reads how much of a member's feed is judged. */
export async function getFeedStatus(
	request: FeedStatusRequest,
): Promise<FeedStatus> {
	const total = await request.store.countFeed(request.memberId);
	const unjudged = await request.store.countUnjudged(request.memberId);
	return { total, unjudged, judged: total - unjudged };
}

/** Clears a member's feed and pool bookmark. Decisions and the pool are untouched. */
export async function emptyFeed(
	request: FeedStatusRequest,
): Promise<FeedStatus> {
	await request.store.resetFeed(request.memberId);
	return getFeedStatus(request);
}

/** Fills a member's feed from the pool, skipping batches with nothing eligible. */
export async function fillFeed(
	request: FillFeedRequest,
): Promise<FeedFillResult> {
	const settings = feedSettings(request.profile);
	const before = await getFeedStatus(request);
	if (before.unjudged >= settings.target)
		return { ...before, added: 0, hasMore: false };
	const filled = await fillBatches({
		request,
		settings,
		unjudged: before.unjudged,
		cursor: await request.store.findFeedCursor(request.memberId),
	});
	const after = await getFeedStatus(request);
	return { ...after, added: filled.added, hasMore: filled.hasMore };
}

interface FillBatchesJob {
	request: FillFeedRequest;
	settings: FillSettings;
	unjudged: number;
	cursor: FeedCursor | null;
}

interface FillBatchesOutcome {
	added: number;
	hasMore: boolean;
}

/** Reads batches below the cursor until something is added, the pool ends, or the target is met. */
async function fillBatches(job: FillBatchesJob): Promise<FillBatchesOutcome> {
	const { request, settings } = job;
	let cursor = job.cursor;
	let added = 0;
	while (true) {
		const candidates = await request.store.listPoolBatch({
			memberId: request.memberId,
			cursor,
			limit: settings.batch,
		});
		if (candidates.length === 0) return { added, hasMore: false };
		const outcome = await addCandidates({
			candidates,
			request,
			target: settings.target,
			unjudged: job.unjudged + added,
		});
		added += outcome.added;
		cursor = outcome.cursor ?? cursor;
		if (outcome.cursor !== null)
			await request.store.saveFeedCursor(outcome.cursor);
		if (outcome.reachedTarget || candidates.length < settings.batch)
			return { added, hasMore: false };
		if (outcome.added > 0) return { added, hasMore: true };
	}
}

interface AddCandidatesRequest {
	candidates: PoolCandidate[];
	request: FillFeedRequest;
	target: number;
	unjudged: number;
}

interface FillOutcome {
	added: number;
	cursor: FeedCursor | null;
	reachedTarget: boolean;
}

async function addCandidates(
	input: AddCandidatesRequest,
): Promise<FillOutcome> {
	const { candidates, request, target, unjudged } = input;
	const entries: FeedEntry[] = [];
	const offers = new Map<string, OfferFacts>();
	let added = 0;
	let cursor: FeedCursor | null = null;
	let reachedTarget = false;
	for (const candidate of candidates) {
		cursor = cursorOf(request.memberId, candidate);
		if (!eligible(candidate, request)) continue;
		entries.push(entryFor(candidate, request));
		offers.set(candidate.offer.id, candidate.offer);
		added += 1;
		if (unjudged + added >= target) {
			reachedTarget = true;
			break;
		}
	}
	if (entries.length > 0) await publishEntries(request, entries, offers);
	return { added, cursor, reachedTarget };
}

function eligible(candidate: PoolCandidate, request: FillFeedRequest): boolean {
	if (candidate.marketStatus !== undefined) return false;
	if (candidate.inFeed) return false;
	const run = runFilters(request.filters, {
		offer: candidate.offer,
		dwelling: candidate.dwelling,
		profile: request.profile,
		comparables: [],
	});
	return run.passed;
}

function entryFor(
	candidate: PoolCandidate,
	request: FillFeedRequest,
): FeedEntry {
	return {
		memberId: request.memberId,
		offerId: candidate.offer.id,
		addedAt: candidate.enteredAt,
		state: request.profile.gate ? "to-evaluate" : "accepted",
	};
}

async function publishEntries(
	request: FillFeedRequest,
	entries: FeedEntry[],
	offers: Map<string, OfferFacts>,
): Promise<void> {
	await request.store.addFeedEntries(entries);
	const full = new Map(
		(
			await request.store.findOffers(
				entries.map((entry) => entry.offerId),
			)
		).map((offer) => [offer.id, offer]),
	);
	for (const entry of entries) {
		const offer = fullOffer(entry.offerId, full, offers);
		if (offer === undefined) continue;
		await request.events.emit("offer.passed", { offer, feed: entry });
	}
}

function fullOffer(
	id: string,
	full: Map<string, Offer>,
	facts: Map<string, OfferFacts>,
): Offer | undefined {
	const loaded = full.get(id);
	if (loaded !== undefined) return loaded;
	const known = facts.get(id);
	return known === undefined ? undefined : { ...known, versions: [] };
}

function cursorOf(memberId: string, candidate: PoolCandidate): FeedCursor {
	return {
		memberId,
		enteredAt: candidate.enteredAt,
		offerId: candidate.offer.id,
	};
}
