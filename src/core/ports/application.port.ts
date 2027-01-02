import type { AgentAnalysis } from "../schemas/agent.js";
import type { AreaPrice } from "../domain/area-price.js";
import type { Analysis, Interaction } from "../domain/analysis.js";
import type { Decision, UserStatus } from "../domain/decision.js";
import type { Dwelling } from "../domain/dwelling.js";
import type { FeedEntry } from "../domain/feed.js";
import type { Listing } from "../domain/listing.js";
import type { Offer } from "../domain/offer.js";
import type { PipelineEvent } from "../domain/events.js";
import type { SaleEstimate, SaleInput } from "../domain/sale.js";
import type { Verdict } from "../domain/verdict.js";
import type { Profile } from "../schemas/profile.js";
import type { Instance } from "../schemas/instance.js";
import type { Config } from "../schemas/config.js";
import type { InitInput } from "../schemas/init.js";
import type {
	InteractionInput,
	InviteInput,
	ProfileGetInput,
	ProfileSetInput,
	PublishInput,
	QueueInput,
	VerdictInput,
} from "../schemas/requests.js";
import type { Identity, Invite, Member } from "../domain/member.js";
import type { FeatureCount, MatchedOffer, OfferSummary } from "./store.port.js";

/** Core and api versions, for compatibility checks between core and interfaces. */
export interface VersionInfo {
	core: string;
	api: number;
}

/** One validation finding: what was examined, whether it passed, and the detail or fix. */
export interface Finding {
	name: string;
	ok: boolean;
	detail?: string;
}

/** The complete validation result: every finding in one place. */
export interface ValidationReport {
	findings: Finding[];
}

/** One offer with one member's judgment, feed entry, analyses, interactions, and the pool's verdicts. */
export interface OfferDetail {
	offer: Offer;
	dwelling: Dwelling;
	decision?: Decision;
	feed?: FeedEntry;
	analyses: Analysis[];
	interactions: Interaction[];
	verdicts: Verdict[];
	/** Its price per square meter against its area, when both are known. */
	areaPrice?: AreaPrice;
	/** Predicted sale price from historical sales, when enough comparables exist. */
	saleEstimate?: SaleEstimate;
}

/** A request scoped to one member. */
export interface MemberQuery {
	memberId: string;
}

/** The size of one member's feed, split by judgment. */
export interface FeedStatus {
	total: number;
	unjudged: number;
	judged: number;
}

/** One fill attempt: how many were added, and whether the pool has more. */
export interface FeedFillResult extends FeedStatus {
	added: number;
	hasMore: boolean;
}

/** A request for one offer, as seen by a member. */
export interface OfferQuery {
	memberId: string;
	offerId: string;
}

/** A request to record a judgment on a member's decision. */
export interface VerdictCommand {
	memberId: string;
	offerId: string;
	verdict: VerdictInput;
}

/** A request to record a member's reaction to an offer. */
export interface InteractionCommand {
	memberId: string;
	offerId: string;
	interaction: InteractionInput;
}

/** A request for a page of a member's queue. */
export interface QueueQuery {
	memberId: string;
	queue: QueueInput;
}

/** A request for a member's profile digest. */
export interface DigestQuery {
	memberId: string;
}

/** A request to re-deliver an event to a member's offers. */
export interface PublishQuery {
	memberId: string;
	publish: PublishInput;
}

/** A request to scan providers into the world's offers. */
export interface ScanQuery {
	memberId: string;
	providerId?: string;
}

/** One configured provider, as listed from the config. */
export interface ProviderSummary {
	id: string;
	type: string;
	country: string;
	markets: string[];
	enabled: boolean;
}

/** The result of a capped provider trial. */
export interface ProviderTestResult {
	fetched: number;
	sample: Listing[];
}

/** The result of a scan run. */
export interface ScanResult {
	fetched: number;
	stored: number;
	deadLettered: number;
}

/** One page of the queue for a status, plus the total number of offers in it. */
export interface QueueResult {
	offers: OfferSummary[];
	total: number;
}

/** Every offer the member and somebody else both like, newest match first. */
export interface MatchesResult {
	matches: MatchedOffer[];
}

/** The id of the recorded judgment. */
export interface VerdictResult {
	analysisId: string;
}

/** The recorded reaction's id and the resulting user status. */
export interface InteractionResult {
	interactionId: string;
	userStatus: UserStatus;
}

/** A profile subtree and the path it came from. */
export interface ProfileValueResult {
	path: string | null;
	value: unknown;
}

/** The path and value written by a profile set. */
export interface ProfileSetResult {
	path: string;
	value: unknown;
}

/** A price distribution: min, median, and max. */
export interface PriceStats {
	min: number;
	median: number;
	max: number;
}

/** The profile digest: explicit profile plus interaction stats. */
export interface DigestStats {
	favorited: { count: number; offers: OfferSummary[] };
	/** The liked offers that were starred. */
	starred: OfferSummary[];
	rejected: { count: number; reasons: FeatureCount[] };
	priceBands: { favorited: PriceStats | null; overall: PriceStats | null };
	topFeatures: {
		layouts: FeatureCount[];
		bedrooms: FeatureCount[];
		ber: FeatureCount[];
	};
	seen: { viewed: number; total: number };
}

/** One digest run: the profile, the stats, and when it was generated. */
export interface DigestResult {
	profile: Profile;
	stats: DigestStats;
	generatedAt: string;
}

/** The result of a re-publish: which event, and how many offers it went out for. */
export interface PublishResult {
	event: PipelineEvent;
	published: number;
}

/** One configured filter, as listed from the config. */
export interface FilterSummary {
	id: string;
	enabled: boolean;
	missing: "skip" | "fail";
	available: boolean;
}

/** One non-passing example from a filter dry-run. */
export interface FilterCheckExample {
	offerId: string;
	outcome: "pass" | "fail" | "skip";
	reason: string;
}

/** The distribution of a filter over stored offers. */
export interface FilterCheckResult {
	evaluated: number;
	pass: number;
	fail: number;
	skip: number;
	examples: FilterCheckExample[];
}

/** A request to read a member's profile, optionally at a dotted path. */
export interface ProfileGetQuery extends ProfileGetInput {
	memberId: string;
}

/** A request to set one dotted path on a member's profile. */
export interface ProfileSetQuery extends ProfileSetInput {
	memberId: string;
}

/** A request to create a member's profile when none exists yet. */
export interface ProfileCreateCommand {
	memberId: string;
	profile: Profile;
}

/** The result of initializing an instance: its deployment identity and database path. */
export interface InitResult {
	instance: Instance;
	database: string;
}

/** A request to initialize an instance. */
export interface InitCommand {
	input: InitInput;
	force: boolean;
}

/** A request to import a legacy workspace's config files. */
export interface ImportConfigCommand {
	name: string;
	force: boolean;
}

/** Admin reads: version and workspace validation. */
export interface AdminPort {
	getVersion(): VersionInfo;
	validateWorkspace(): ValidationReport;
}

/** Members and pending invites, for the admin surface. */
export interface MembersPort {
	listMembers(): Promise<MemberDirectory>;
	inviteMember(input: InviteInput): Promise<Invite>;
}

/** Resolves a verified external identity to a member, binding invites on first login. */
export interface AuthPort {
	resolveIdentity(identity: Identity): Promise<Member | null>;
}

/** Bound members plus pending invitations. */
export interface MemberDirectory {
	members: Member[];
	invites: Invite[];
}

/** Bootstrap and config: init, import, the shared config, and member profiles. */
export interface ConfigPort {
	init(request: InitCommand): Promise<InitResult>;
	importConfig(request: ImportConfigCommand): Promise<InitResult>;
	getConfig(): Promise<Config>;
	setConfig(config: Config): Promise<Config>;
	getProfile(input: ProfileGetQuery): Promise<ProfileValueResult>;
	createProfile(input: ProfileCreateCommand): Promise<ProfileValueResult>;
	setProfile(input: ProfileSetQuery): Promise<ProfileSetResult>;
}

/** Offer reads, the member's feed, and their matches. */
export interface OffersPort {
	getOffer(input: OfferQuery): Promise<OfferDetail>;
	listQueue(input: QueueQuery): Promise<QueueResult>;
	listMatches(input: MemberQuery): Promise<MatchesResult>;
	getFeedStatus(input: MemberQuery): Promise<FeedStatus>;
	fillFeed(input: MemberQuery): Promise<FeedFillResult>;
	emptyFeed(input: MemberQuery): Promise<FeedStatus>;
}

/** Member judgments, reactions, learning, and re-publishing. */
export interface JudgmentsPort {
	setVerdict(input: VerdictCommand): Promise<VerdictResult>;
	interact(input: InteractionCommand): Promise<InteractionResult>;
	getDigest(input: DigestQuery): Promise<DigestResult>;
	publishNow(input: PublishQuery): Promise<PublishResult>;
}

/** One offer to analyse for one member. */
export interface AnalyseCommand {
	memberId: string;
	offerId: string;
	/** Ask the model again although an analysis is already recorded. */
	force?: boolean;
}

/** The recorded analysis and what the model said. */
export interface AnalyseResult {
	analysisId: string;
	analysis: AgentAnalysis;
	/** True when an earlier analysis was returned and the model was not asked. */
	reused?: boolean;
	model?: string;
	usage?: { inputTokens?: number; outputTokens?: number };
}

/** What a language model does for a member. */
export interface AgentCapabilityPort {
	analyseOffer(input: AnalyseCommand): Promise<AnalyseResult>;
}

/** Provider and filter catalogue. */
export interface CatalogPort {
	listProviders(): ProviderSummary[];
	listFilters(): FilterSummary[];
	checkFilter(id: string): Promise<FilterCheckResult>;
	testProvider(id: string): Promise<ProviderTestResult>;
}

/** A request to import normalized historical sales. */
export interface ImportSalesCommand {
	sales: SaleInput[];
}

/** The number of sales saved and the total stored afterwards. */
export interface SalesImportResult {
	imported: number;
	total: number;
}

/** Historical sale imports. */
export interface SalesPort {
	importSales(input: ImportSalesCommand): Promise<SalesImportResult>;
}

/** The scan command. */
export interface ScanPort {
	scan(input: ScanQuery): Promise<ScanResult>;
}

/** The use-case surface every inbound (primary) adapter drives. Inbound adapters depend on this alone. */
export interface ApplicationPort
	extends
		AdminPort,
		MembersPort,
		AuthPort,
		ConfigPort,
		OffersPort,
		JudgmentsPort,
		AgentCapabilityPort,
		CatalogPort,
		SalesPort,
		ScanPort {}
