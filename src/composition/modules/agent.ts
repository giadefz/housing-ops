import { buildFilterStages } from "../../adapters/secondary/filters/registry.js";
import type { AgentCapabilityPort } from "../../core/ports/application.port.js";
import { DEFAULT_AGENT_LIMITS } from "../../core/schemas/agent.js";
import { createAgentLimiter } from "../../core/services/agent-limiter.js";
import { analyseOffer } from "../../core/services/agent.service.js";
import { memberProfile, withStore } from "../store.js";
import type { Wiring } from "../types.js";

/** What a language model does for a member. */
export function agentModule(wiring: Wiring): AgentCapabilityPort {
	const { root, storeFactory, clock, events, pack, agent } = wiring;
	const limiter = createAgentLimiter(
		wiring.agentLimits ?? DEFAULT_AGENT_LIMITS,
	);
	return {
		analyseOffer: (input) =>
			analyseOffer({
				withStore: (use) => withStore(storeFactory, root, use),
				loadProfile: (store) => memberProfile(store, input.memberId),
				agent,
				limiter,
				filters: buildFilterStages(
					wiring.runtime.pipelineText,
					pack.code,
					wiring.filters,
				),
				clock,
				events,
				pack,
				memberId: input.memberId,
				offerId: input.offerId,
				force: input.force,
				signal: new AbortController().signal,
				log: (message) =>
					process.stderr.write(`housing-ops: agent: ${message}\n`),
			}),
	};
}
