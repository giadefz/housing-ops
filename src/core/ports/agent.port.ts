/** Controls for one agent call: cancellation and logging. */
export interface AgentContext {
	signal: AbortSignal;
	log(message: string): void;
}

/** A task identifier and its JSON-shaped input. */
export interface AgentRequest {
	task: string;
	input: Record<string, unknown>;
}

/** What came back. The output is untrusted: the caller validates it. */
export interface AgentResponse {
	output: unknown;
	model?: string;
	usage?: { inputTokens?: number; outputTokens?: number };
}

/** A language model behind a vendor-neutral seam. Implemented by a secondary adapter. */
export interface AgentPort {
	run(request: AgentRequest, context: AgentContext): Promise<AgentResponse>;
}
