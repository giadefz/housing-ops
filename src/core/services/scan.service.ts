import crypto from "node:crypto";
import type { CountryPack } from "../domain/country-pack.js";
import type { Decision } from "../domain/decision.js";
import {
	createDwelling,
	type Attributes,
	type Dwelling,
	type NewDwelling,
} from "../domain/dwelling.js";
import type { FeedEntry, FeedMember } from "../domain/feed.js";
import { normalizeListing, type NewOffer } from "../domain/listing.js";
import type { Offer, OfferVersion } from "../domain/offer.js";
import type { Verdict } from "../domain/verdict.js";
import { errorMessage } from "../errors/message.js";
import type { ScanResult } from "../ports/application.port.js";
import type { ClockPort } from "../ports/clock.port.js";
import type { EventBus } from "../ports/event-bus.port.js";
import type { FetchContext, ProviderPort } from "../ports/provider.port.js";
import type {
	DeadLetterEntry,
	OfferStorePort,
	PoolEntryRecord,
	RunStats,
	ScanBatchWrite,
	ScanVerdict,
	StoredPoolEntry,
} from "../ports/store.port.js";
import type { Profile } from "../schemas/profile.js";
import { runFilters, type FilterStage } from "./pipeline.service.js";

export interface ScanDependencies {
	providers: ProviderPort[];
	events: EventBus;
	store: OfferStorePort;
	pack: CountryPack;
	clock: ClockPort;
	poolProfile: Profile;
	filters: FilterStage[];
	members: FeedMember[];
	paceMs?: number;
	log?: (message: string) => void;
}

interface ScanWiring {
	store: OfferStorePort;
	events: EventBus;
	pack: CountryPack;
	clock: ClockPort;
	poolProfile: Profile;
	filters: FilterStage[];
	members: FeedMember[];
	fetch: FetchContext;
}

/** An offer the pool phase let through, with the dwelling the member filter needs. */
interface PooledOffer {
	offer: Offer;
	dwelling: Dwelling;
	enteredAt: string;
	changed: boolean;
}

/** One provider's contribution to the pool phase. */
interface PoolPhase {
	result: ScanResult;
	pooled: PooledOffer[];
}

const EMPTY_RESULT: ScanResult = { fetched: 0, stored: 0, deadLettered: 0 };
const EMPTY_PHASE: PoolPhase = { result: EMPTY_RESULT, pooled: [] };
const FETCH_TIMEOUT_MS = 60_000;
const SCAN_BATCH_SIZE = 100;

/** Fetches each provider into the pool, then builds the member's feed from what the scan pooled. */
export function scan(dependencies: ScanDependencies): Promise<ScanResult> {
	const wiring = toWiring(dependencies);
	const addedAt = wiring.clock.now();
	return runPoolPhase(dependencies.providers, wiring).then((phase) =>
		buildFeed(wiring, phase.pooled, addedAt).then(() => phase.result),
	);
}

function toWiring(dependencies: ScanDependencies): ScanWiring {
	const { store, events, pack, clock, poolProfile, filters, members } =
		dependencies;
	return {
		store,
		events,
		pack,
		clock,
		poolProfile,
		filters,
		members,
		fetch: createFetchContext(dependencies),
	};
}

async function runPoolPhase(
	providers: ProviderPort[],
	wiring: ScanWiring,
): Promise<PoolPhase> {
	return providers.reduce(
		async (previous, provider) =>
			mergePhases(await previous, await scanProvider(provider, wiring)),
		Promise.resolve(EMPTY_PHASE),
	);
}

async function scanProvider(
	provider: ProviderPort,
	wiring: ScanWiring,
): Promise<PoolPhase> {
	const runId = await wiring.store.startRun(provider.id);
	const phase = await foldRecords(provider, runId, wiring);
	await wiring.store.finishRun(runId, toRunStats(phase));
	return phase;
}

async function foldRecords(
	provider: ProviderPort,
	runId: string,
	wiring: ScanWiring,
): Promise<PoolPhase> {
	const pooled: PooledOffer[] = [];
	let result = EMPTY_RESULT;
	for await (const records of batches(
		provider.fetch({}, wiring.fetch),
		SCAN_BATCH_SIZE,
	)) {
		const outcome = await storeBatch({ records, provider, runId, wiring });
		result = addResults(result, outcome.result);
		pooled.push(...outcome.pooled);
	}
	return { result, pooled };
}

/** Groups a provider stream into fixed-size batches. */
async function* batches<T>(
	source: AsyncIterable<T>,
	size: number,
): AsyncIterable<T[]> {
	let current: T[] = [];
	for await (const item of source) {
		current.push(item);
		if (current.length >= size) {
			yield current;
			current = [];
		}
	}
	if (current.length > 0) yield current;
}

interface BatchJob {
	records: unknown[];
	provider: ProviderPort;
	runId: string;
	wiring: ScanWiring;
}

/** A normalized record whose facts are ready for the batch lookups. */
interface PreparedRecord {
	record: unknown;
	fetchedAt: string;
	dwelling: NewDwelling;
	attributes: Attributes;
	addressKey: string;
	offer: NewOffer;
}

interface PreparedBatch {
	records: PreparedRecord[];
	deadLetters: DeadLetterEntry[];
}

interface BatchOutcome {
	result: ScanResult;
	pooled: PooledOffer[];
}

interface ExistingRecords {
	dwellingsByKey: Map<string, Dwelling>;
	offersByListing: Map<string, Offer>;
}

interface ResolvedRecord {
	dwelling: Dwelling;
	writeDwelling: boolean;
	offer: Offer;
	writeOffer: boolean;
	changed: boolean;
	verdicts: ScanVerdict[];
	passed: boolean;
	enteredAt: string;
}

interface BatchWrites {
	dwellings: Map<string, Dwelling>;
	offers: Map<string, Offer>;
	verdicts: ScanVerdict[];
	pool: PoolEntryRecord[];
}

interface ResolvedBatch {
	writes: BatchWrites;
	candidates: PooledOffer[];
}

type CommitResult =
	| { ok: true; enteredAt: Map<string, string> }
	| { ok: false; deadLetters: DeadLetterEntry[] };

async function storeBatch(job: BatchJob): Promise<BatchOutcome> {
	const prepared = prepareBatch(job);
	const resolved =
		prepared.records.length === 0
			? emptyResolvedBatch()
			: await resolveBatch(job, prepared.records);
	const commit = await commitBatch(job, prepared.records, resolved.writes);
	const deadLetters = [
		...prepared.deadLetters,
		...(commit.ok ? [] : commit.deadLetters),
	];
	await saveDeadLetters(job.wiring.store, deadLetters);
	return {
		result: {
			fetched: job.records.length,
			stored: commit.ok ? prepared.records.length : 0,
			deadLettered: deadLetters.length,
		},
		pooled: commit.ok
			? attachEnteredAt(resolved.candidates, commit.enteredAt)
			: [],
	};
}

function prepareBatch(job: BatchJob): PreparedBatch {
	const records: PreparedRecord[] = [];
	const deadLetters: DeadLetterEntry[] = [];
	for (const record of job.records) {
		try {
			records.push(prepareRecord(record, job.wiring));
		} catch (error) {
			deadLetters.push(deadLetterEntry({ ...job, record, error }));
		}
	}
	return { records, deadLetters };
}

function prepareRecord(record: unknown, wiring: ScanWiring): PreparedRecord {
	const { pack, clock } = wiring;
	const fetchedAt = clock.now();
	const normalized = normalizeListing({ listing: record, pack, fetchedAt });
	const attributes = pack.attributeSchema.parse(
		normalized.dwelling.attributes,
	);
	const addressKey = pack.addressKey(normalized.dwelling.address, attributes);
	return {
		record,
		fetchedAt,
		dwelling: normalized.dwelling,
		attributes,
		addressKey,
		offer: normalized.offer,
	};
}

async function resolveBatch(
	job: BatchJob,
	records: PreparedRecord[],
): Promise<ResolvedBatch> {
	const existing = await loadExisting(job, records);
	return collectBatch(resolveRecords(job, records, existing));
}

async function loadExisting(
	job: BatchJob,
	records: PreparedRecord[],
): Promise<ExistingRecords> {
	const { store } = job.wiring;
	const addressKeys = records.map((entry) => entry.addressKey);
	const listingIds = records.map((entry) => entry.offer.listingId);
	return {
		dwellingsByKey: byKey(
			await store.findDwellingsByAddressKeys(addressKeys),
			(dwelling) => dwelling.addressKey,
		),
		offersByListing: byKey(
			await store.findOffersByListing(job.provider.id, listingIds),
			(offer) => offer.listingId,
		),
	};
}

function byKey<T>(items: T[], keyOf: (item: T) => string): Map<string, T> {
	return new Map(items.map((item) => [keyOf(item), item]));
}

function resolveRecords(
	job: BatchJob,
	records: PreparedRecord[],
	existing: ExistingRecords,
): ResolvedRecord[] {
	const resolved: ResolvedRecord[] = [];
	for (const entry of records) {
		const record = resolveRecord({
			entry,
			provider: job.provider,
			existing,
			wiring: job.wiring,
		});
		registerRecord(existing, entry, record);
		resolved.push(record);
	}
	return resolved;
}

function registerRecord(
	existing: ExistingRecords,
	entry: PreparedRecord,
	record: ResolvedRecord,
): void {
	existing.dwellingsByKey.set(entry.addressKey, record.dwelling);
	existing.offersByListing.set(entry.offer.listingId, record.offer);
}

interface ResolveJob {
	entry: PreparedRecord;
	provider: ProviderPort;
	existing: ExistingRecords;
	wiring: ScanWiring;
}

function resolveRecord(job: ResolveJob): ResolvedRecord {
	const { entry, provider, existing, wiring } = job;
	const residence = resolveDwelling(entry, existing, wiring);
	const resolved = resolveOffer({
		provider,
		newOffer: entry.offer,
		dwellingId: residence.dwelling.id,
		payload: entry.record,
		existing: existing.offersByListing.get(entry.offer.listingId) ?? null,
		fetchedAt: entry.fetchedAt,
	});
	const judged = judgePool({
		offer: resolved.offer,
		dwelling: residence.dwelling,
		resolved,
		wiring,
	});
	return {
		dwelling: residence.dwelling,
		writeDwelling: residence.isNew || residence.changed,
		offer: resolved.offer,
		writeOffer: resolved.isNew || resolved.changed,
		changed: resolved.changed,
		verdicts: verdictRecords(resolved.offer.id, judged.verdicts),
		passed: judged.passed,
		enteredAt: entry.fetchedAt,
	};
}

interface ResolvedDwelling {
	dwelling: Dwelling;
	isNew: boolean;
	changed: boolean;
}

function resolveDwelling(
	entry: PreparedRecord,
	existing: ExistingRecords,
	wiring: ScanWiring,
): ResolvedDwelling {
	const stored = existing.dwellingsByKey.get(entry.addressKey) ?? null;
	const dwelling = createDwelling(
		{
			...entry.dwelling,
			attributes: entry.attributes,
			id: stored?.id ?? crypto.randomUUID(),
		},
		wiring.pack,
	);
	return {
		dwelling,
		isNew: stored === null,
		changed: stored !== null && !sameDwelling(stored, dwelling),
	};
}

/** True when two dwellings carry the same facts. Object key order is ignored. */
function sameDwelling(left: Dwelling, right: Dwelling): boolean {
	return stableJson(left) === stableJson(right);
}

function stableJson(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
	if (typeof value === "object" && value !== null) {
		const entries = Object.entries(value)
			.filter(([, item]) => item !== undefined)
			.sort(([left], [right]) =>
				left < right ? -1 : left > right ? 1 : 0,
			)
			.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`);
		return `{${entries.join(",")}}`;
	}
	return JSON.stringify(value) ?? "undefined";
}

function collectBatch(records: ResolvedRecord[]): ResolvedBatch {
	const writes = emptyWrites();
	const candidates: PooledOffer[] = [];
	for (const record of records) {
		queueWrites(writes, record);
		const candidate = pooledCandidate(record);
		if (candidate === undefined) continue;
		candidates.push(candidate);
		writes.pool.push({
			offerId: record.offer.id,
			enteredAt: record.enteredAt,
		});
	}
	return { writes, candidates };
}

function queueWrites(writes: BatchWrites, record: ResolvedRecord): void {
	if (record.writeDwelling)
		writes.dwellings.set(record.dwelling.id, record.dwelling);
	if (record.writeOffer) writes.offers.set(record.offer.id, record.offer);
	writes.verdicts.push(...record.verdicts);
}

function pooledCandidate(record: ResolvedRecord): PooledOffer | undefined {
	if (!record.passed) return undefined;
	return {
		offer: record.offer,
		dwelling: record.dwelling,
		enteredAt: record.enteredAt,
		changed: record.changed,
	};
}

function emptyWrites(): BatchWrites {
	return {
		dwellings: new Map(),
		offers: new Map(),
		verdicts: [],
		pool: [],
	};
}

function emptyResolvedBatch(): ResolvedBatch {
	return { writes: emptyWrites(), candidates: [] };
}

async function commitBatch(
	job: BatchJob,
	records: PreparedRecord[],
	writes: BatchWrites,
): Promise<CommitResult> {
	const batch = toScanBatchWrite(writes);
	if (!hasWrites(batch)) return { ok: true, enteredAt: new Map() };
	try {
		const stored = await job.wiring.store.saveScanBatch(job.runId, batch);
		return { ok: true, enteredAt: storedEnteredAt(stored) };
	} catch (error) {
		return {
			ok: false,
			deadLetters: records.map((entry) =>
				deadLetterEntry({ ...job, record: entry.record, error }),
			),
		};
	}
}

function toScanBatchWrite(writes: BatchWrites): ScanBatchWrite {
	return {
		dwellings: [...writes.dwellings.values()],
		offers: [...writes.offers.values()],
		verdicts: writes.verdicts,
		pool: writes.pool,
	};
}

function storedEnteredAt(stored: StoredPoolEntry[]): Map<string, string> {
	return new Map(stored.map((entry) => [entry.offerId, entry.enteredAt]));
}

function attachEnteredAt(
	candidates: PooledOffer[],
	enteredAt: Map<string, string>,
): PooledOffer[] {
	return candidates.map((candidate) => ({
		...candidate,
		enteredAt: enteredAt.get(candidate.offer.id) ?? candidate.enteredAt,
	}));
}

function hasWrites(batch: ScanBatchWrite): boolean {
	return (
		batch.dwellings.length > 0 ||
		batch.offers.length > 0 ||
		batch.verdicts.length > 0 ||
		batch.pool.length > 0
	);
}

async function saveDeadLetters(
	store: OfferStorePort,
	deadLetters: DeadLetterEntry[],
): Promise<void> {
	for (const entry of deadLetters) await store.recordDeadLetter(entry);
}

interface PoolJob {
	offer: Offer;
	dwelling: Dwelling;
	resolved: ResolvedOffer;
	wiring: ScanWiring;
}

interface PoolOutcome {
	verdicts: Verdict[];
	passed: boolean;
}

/** Runs the pool filter on a new or changed offer. An unchanged offer is skipped. */
function judgePool(job: PoolJob): PoolOutcome {
	const { offer, dwelling, resolved, wiring } = job;
	if (!resolved.isNew && !resolved.changed)
		return { verdicts: [], passed: false };
	const run = runFilters(wiring.filters, {
		offer,
		dwelling,
		profile: wiring.poolProfile,
		comparables: [],
	});
	return { verdicts: run.verdicts, passed: run.passed };
}

function verdictRecords(offerId: string, verdicts: Verdict[]): ScanVerdict[] {
	return verdicts.map((verdict) => ({ offerId, verdict }));
}

/** Adds each pooled offer to every member's feed when their profile lets it through. */
async function buildFeed(
	wiring: ScanWiring,
	pooled: PooledOffer[],
	addedAt: string,
): Promise<void> {
	for (const member of wiring.members)
		await buildMemberFeed({ member, pooled, wiring, addedAt });
}

interface MemberFeedJob {
	member: FeedMember;
	pooled: PooledOffer[];
	wiring: ScanWiring;
	/** One timestamp per scan: a new batch shares the same feed age and is stably shuffled. */
	addedAt: string;
}

type FeedEvent =
	| { kind: "passed"; offer: Offer; feed: FeedEntry }
	| { kind: "updated"; offer: Offer; feed: FeedEntry; decision?: Decision };

/** Builds one member's feed from the pooled offers with fixed lookups and one insert. */
async function buildMemberFeed(job: MemberFeedJob): Promise<void> {
	const { member, pooled, wiring, addedAt } = job;
	if (pooled.length === 0) return;
	const { store } = wiring;
	const offerIds = pooled.map((entry) => entry.offer.id);
	const existing = mapByOfferId(
		await store.findFeedEntries(member.memberId, offerIds),
	);
	const changedIds = pooled
		.filter((entry) => entry.changed && existing.has(entry.offer.id))
		.map((entry) => entry.offer.id);
	const decisions =
		changedIds.length === 0
			? new Map<string, Decision>()
			: mapByOfferId(
					await store.findDecisions(member.memberId, changedIds),
				);
	const additions: FeedEntry[] = [];
	const events: FeedEvent[] = [];
	for (const entry of pooled) {
		const feed = existing.get(entry.offer.id);
		if (feed !== undefined) {
			if (entry.changed) {
				const decision = decisions.get(entry.offer.id);
				events.push({
					kind: "updated",
					offer: entry.offer,
					feed,
					...(decision === undefined ? {} : { decision }),
				});
			}
			continue;
		}
		const run = runFilters(wiring.filters, {
			offer: entry.offer,
			dwelling: entry.dwelling,
			profile: member.profile,
			comparables: [],
		});
		if (!run.passed) continue;
		const added = feedEntryFor(entry, member, addedAt);
		additions.push(added);
		events.push({ kind: "passed", offer: entry.offer, feed: added });
	}
	if (additions.length > 0) await store.addFeedEntries(additions);
	for (const event of events) await emitFeedEvent(event, wiring);
}

function mapByOfferId<T extends { offerId: string }>(
	items: T[],
): Map<string, T> {
	return new Map(items.map((item) => [item.offerId, item]));
}

function feedEntryFor(
	entry: PooledOffer,
	member: FeedMember,
	addedAt: string,
): FeedEntry {
	return {
		memberId: member.memberId,
		offerId: entry.offer.id,
		addedAt,
		state: member.profile.gate ? "to-evaluate" : "accepted",
	};
}

async function emitFeedEvent(
	event: FeedEvent,
	wiring: ScanWiring,
): Promise<void> {
	if (event.kind === "passed") {
		await wiring.events.emit("offer.passed", {
			offer: event.offer,
			feed: event.feed,
		});
		return;
	}
	await wiring.events.emit("offer.updated", {
		offer: event.offer,
		feed: event.feed,
		...(event.decision === undefined ? {} : { decision: event.decision }),
	});
}

function mergePhases(left: PoolPhase, right: PoolPhase): PoolPhase {
	return {
		result: addResults(left.result, right.result),
		pooled: [...left.pooled, ...right.pooled],
	};
}

interface OfferJob {
	provider: ProviderPort;
	newOffer: NewOffer;
	dwellingId: string;
	payload: unknown;
	existing: Offer | null;
	fetchedAt: string;
}

interface ResolvedOffer {
	offer: Offer;
	changed: boolean;
	isNew: boolean;
}

function resolveOffer(job: OfferJob): ResolvedOffer {
	const { provider, newOffer, dwellingId, payload, existing, fetchedAt } =
		job;
	return {
		offer: {
			id: existing?.id ?? crypto.randomUUID(),
			dwellingId,
			provider: provider.id,
			listingId: newOffer.listingId,
			url: newOffer.url,
			market: newOffer.market,
			price: newOffer.price,
			images: newOffer.images,
			description: newOffer.description,
			postedAt: newOffer.postedAt,
			fetchedAt,
			versions: nextVersions({ existing, newOffer, payload }),
		},
		changed: existing !== null && hasChanged(existing, newOffer),
		isNew: existing === null,
	};
}

interface VersionJob {
	existing: Offer | null;
	newOffer: NewOffer;
	payload: unknown;
}

/** A version is recorded only when the listing changed, so history means "a change happened". */
function nextVersions(job: VersionJob): OfferVersion[] {
	const { existing, newOffer, payload } = job;
	if (existing === null) return [snapshot(1, newOffer, payload)];
	if (!hasChanged(existing, newOffer)) return existing.versions;
	const version = existing.versions.length + 1;
	return [...existing.versions, snapshot(version, newOffer, payload)];
}

function snapshot(
	version: number,
	newOffer: NewOffer,
	payload: unknown,
): OfferVersion {
	return {
		version,
		fetchedAt: newOffer.fetchedAt,
		price: newOffer.price,
		payload,
	};
}

function hasChanged(existing: Offer, newOffer: NewOffer): boolean {
	return (
		existing.price.amount !== newOffer.price.amount ||
		existing.price.currency !== newOffer.price.currency ||
		existing.price.period !== newOffer.price.period ||
		existing.url !== newOffer.url ||
		existing.market !== newOffer.market ||
		existing.description !== newOffer.description ||
		existing.postedAt !== newOffer.postedAt ||
		JSON.stringify(existing.images) !== JSON.stringify(newOffer.images)
	);
}

interface DeadLetterJob {
	record: unknown;
	provider: ProviderPort;
	runId: string;
	wiring: ScanWiring;
	error: unknown;
}

function deadLetterEntry(job: DeadLetterJob): DeadLetterEntry {
	const { record, provider, runId, wiring, error } = job;
	return {
		runId,
		provider: provider.id,
		payload: record,
		error: errorMessage(error),
		receivedAt: wiring.clock.now(),
	};
}

function addResults(left: ScanResult, right: ScanResult): ScanResult {
	return {
		fetched: left.fetched + right.fetched,
		stored: left.stored + right.stored,
		deadLettered: left.deadLettered + right.deadLettered,
	};
}

function toRunStats(phase: PoolPhase): RunStats {
	return {
		fetched: phase.result.fetched,
		normalized: phase.result.stored,
		passed: phase.pooled.length,
		failed: phase.result.deadLettered,
		skipped: 0,
		stored: phase.result.stored,
	};
}

function createFetchContext(dependencies: ScanDependencies): FetchContext {
	const { paceMs = 0, log = () => {} } = dependencies;
	return {
		signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		pace: async () => {
			if (paceMs > 0) await sleep(paceMs);
		},
		log,
	};
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
