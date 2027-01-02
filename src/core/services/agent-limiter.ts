import { AgentBusyError, AgentRateLimitedError } from "../errors/agent.js";
import type { AnalyseResult } from "../ports/application.port.js";
import type { AgentLimits } from "../schemas/agent.js";

const DAY_MS = 86_400_000;

/** Keeps the paid calls of each member in bounds. In memory: one process, one count. */
export interface AgentLimiter {
	/** Runs one analysis per member at a time; a repeat of the running one shares its result. */
	run(
		memberId: string,
		offerId: string,
		work: () => Promise<AnalyseResult>,
	): Promise<AnalyseResult>;
	/** Counts one model call, or refuses it. */
	admit(memberId: string, now: number): void;
}

export function createAgentLimiter(limits: AgentLimits): AgentLimiter {
	const running = new Map<
		string,
		{ offerId: string; result: Promise<AnalyseResult> }
	>();
	const calls = new Map<string, number[]>();
	return {
		run(memberId, offerId, work) {
			const current = running.get(memberId);
			if (current?.offerId === offerId) return current.result;
			if (current) return Promise.reject(new AgentBusyError());
			const result = work().finally(() => running.delete(memberId));
			running.set(memberId, { offerId, result });
			return result;
		},
		admit(memberId, now) {
			const recent = (calls.get(memberId) ?? []).filter(
				(at) => now - at < DAY_MS,
			);
			const last = recent.at(-1);
			if (recent.length >= limits.maxPerDay)
				throw new AgentRateLimitedError("the daily limit is reached");
			if (last !== undefined && now - last < limits.minIntervalMs)
				throw new AgentRateLimitedError("the last call was too recent");
			calls.set(memberId, [...recent, now]);
		},
	};
}
