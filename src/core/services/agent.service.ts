import type { Analysis } from "../domain/analysis.js";
import { areaMedians, compareWithArea } from "../domain/area-price.js";
import type { CountryPack } from "../domain/country-pack.js";
import { isMarketClosed, recordJudgment } from "../domain/decision.js";
import { AgentError, AgentUnavailableError } from "../errors/agent.js";
import {
	InvalidTransitionError,
	OfferNotInFeedError,
} from "../errors/offer.js";
import type { AgentPort, AgentResponse } from "../ports/agent.port.js";
import type { AnalyseResult } from "../ports/application.port.js";
import type { ClockPort } from "../ports/clock.port.js";
import type { EventBus } from "../ports/event-bus.port.js";
import type { OfferStorePort } from "../ports/store.port.js";
import { AgentAnswerSchema, type AgentAnalysis } from "../schemas/agent.js";
import type { Profile } from "../schemas/profile.js";
import { analysisContext, triesToInstruct } from "./agent-context.js";
import type { AgentLimiter } from "./agent-limiter.js";
import { findOrOpenDecision, getOffer } from "./offer.service.js";
import { runFilters, type FilterStage } from "./pipeline.service.js";
import { setVerdict } from "./verdict.service.js";

/** One request to have the model analyse an offer for a member. */
export interface AnalyseRequest {
	/** Runs one operation on the store: it is not held open while the model thinks. */
	withStore<T>(use: (store: OfferStorePort) => Promise<T>): Promise<T>;
	loadProfile(store: OfferStorePort): Promise<Profile>;
	agent: AgentPort | undefined;
	limiter: AgentLimiter;
	filters: FilterStage[];
	clock: ClockPort;
	events: EventBus;
	pack: CountryPack;
	memberId: string;
	offerId: string;
	force?: boolean;
	signal: AbortSignal;
	log(message: string): void;
}

/** What the store says before the model is asked. */
interface Prepared {
	existing?: Analysis;
	input: Record<string, unknown>;
	/** Why the member's own filters turn the offer down, when they do. */
	failed: string[];
	injection: boolean;
}

/** Asks the model about one offer, validates the answer, and records it as a verdict. */
export async function analyseOffer(
	request: AnalyseRequest,
): Promise<AnalyseResult> {
	const { agent, limiter, memberId, offerId } = request;
	if (agent === undefined) throw new AgentUnavailableError();
	return limiter.run(memberId, offerId, async () => {
		const prepared = await request.withStore((store) =>
			prepare(request, store),
		);
		if (prepared.existing && !request.force)
			return reused(prepared.existing);
		limiter.admit(memberId, Date.parse(request.clock.now()));
		const response = await ask(request, agent, prepared.input);
		return record(request, prepared, response);
	});
}

/** Refuses an offer the member cannot have analysed: not theirs to see, or off the market. */
async function assertOpen(
	store: OfferStorePort,
	memberId: string,
	offerId: string,
): Promise<void> {
	if ((await store.findFeedEntry(memberId, offerId)) === null)
		throw new OfferNotInFeedError(offerId);
	const decisions = await store.listDecisionsForOffer(offerId);
	const closed = decisions.find((d) => isMarketClosed(d.marketStatus));
	if (closed || (await store.hasMarketOutcome(offerId)))
		throw new InvalidTransitionError(
			closed?.marketStatus ?? "closed",
			"hold",
		);
}

async function prepare(
	request: AnalyseRequest,
	store: OfferStorePort,
): Promise<Prepared> {
	const { memberId, offerId, pack } = request;
	const { offer, dwelling } = await getOffer(store, memberId, offerId);
	await assertOpen(store, memberId, offerId);
	recordJudgment(
		await findOrOpenDecision(store, memberId, offerId),
		"analyse",
		"hold",
	);
	const analyses = await store.listAnalyses(memberId, offerId);
	const existing = analyses
		.filter((analysis) => analysis.tier === "analyse")
		.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
		.at(-1);
	const profile = await request.loadProfile(store);
	const medians = areaMedians(await store.listPricedHomes(), pack);
	const areaPrice = compareWithArea({ ...offer, ...dwelling }, medians, pack);
	const run = runFilters(request.filters, {
		offer,
		dwelling,
		profile,
		comparables: [],
	});
	return {
		existing,
		input: analysisContext(offer, dwelling, profile, areaPrice),
		failed: run.verdicts
			.filter((verdict) => verdict.outcome === "fail")
			.map((verdict) => `${verdict.filterId}: ${verdict.reason}`),
		injection: triesToInstruct(offer, dwelling),
	};
}

/** Calls the model and logs what it cost, never what was said. */
async function ask(
	request: AnalyseRequest,
	agent: AgentPort,
	input: Record<string, unknown>,
): Promise<AgentResponse> {
	const { signal, log } = request;
	const started = performance.now();
	let response: AgentResponse | undefined;
	try {
		response = await agent.run(
			{ task: "analyse-offer", input },
			{ signal, log },
		);
		return response;
	} finally {
		const { model, usage } = response ?? {};
		log(
			`analyse-offer ${response ? "answered" : "failed"} model=${model ?? "?"} in=${usage?.inputTokens ?? "?"} out=${usage?.outputTokens ?? "?"} ms=${Math.round(performance.now() - started)}`,
		);
	}
}

async function record(
	request: AnalyseRequest,
	prepared: Prepared,
	response: AgentResponse,
): Promise<AnalyseResult> {
	const { clock, events, memberId, offerId } = request;
	const analysis = checked(validated(response), prepared);
	const { analysisId } = await request.withStore(async (store) => {
		// The listing may have closed while the model was thinking.
		await assertOpen(store, memberId, offerId);
		return setVerdict({
			store,
			clock,
			events,
			memberId,
			offerId,
			input: analysis,
		});
	});
	const { model, usage } = response;
	return { analysisId, analysis, model, usage };
}

/** The filters have the last word, and an order found in the listing is told. */
function checked(
	analysis: AgentAnalysis,
	{ failed, injection }: Prepared,
): AgentAnalysis {
	const flags = [...(analysis.redFlags ?? [])];
	if (injection) flags.push("the listing text tries to instruct the model");
	const overruled = analysis.verdict === "shortlist" && failed.length > 0;
	if (overruled) flags.push(`not shortlisted: ${failed.join("; ")}`);
	return {
		...analysis,
		verdict: overruled ? "hold" : analysis.verdict,
		redFlags: flags.length > 0 ? flags : undefined,
	};
}

function validated(response: AgentResponse): AgentAnalysis {
	const parsed = AgentAnswerSchema.safeParse(response.output);
	if (parsed.success) return { tier: "analyse", ...parsed.data };
	const fields = parsed.error.issues.map((issue) => issue.path.join("."));
	throw new AgentError(
		`the answer is not an analysis (${fields.filter(Boolean).join(", ") || "unexpected shape"})`,
	);
}

function reused(found: Analysis): AnalyseResult {
	const { verdict, reason, pros, cons } = found;
	const { priceAssessment, redFlags, recommendation, confidence } = found;
	return {
		analysisId: found.id,
		reused: true,
		analysis: {
			tier: "analyse",
			verdict: verdict as AgentAnalysis["verdict"],
			reason,
			pros,
			cons,
			priceAssessment,
			redFlags,
			recommendation,
			confidence,
		},
	};
}
