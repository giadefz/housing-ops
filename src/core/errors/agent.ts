import { AppError } from "./app-error.js";

/** Thrown when an agent operation is asked for and no model is configured. */
export class AgentUnavailableError extends AppError {
	readonly code = "AGENT_UNAVAILABLE" as const;

	constructor() {
		super("no agent is configured", {
			hint: "set the agent API key and model in the environment",
		});
		this.name = "AgentUnavailableError";
	}
}

/** Thrown when the model cannot be reached or answers with something unusable. */
export class AgentError extends AppError {
	readonly code = "AGENT_ERROR" as const;

	constructor(reason: string, cause?: unknown) {
		super(`agent: ${reason}`, { cause });
		this.name = "AgentError";
	}
}

/** Thrown when the member already has another analysis running. */
export class AgentBusyError extends AppError {
	readonly code = "AGENT_BUSY" as const;

	constructor() {
		super("another analysis is still running", {
			hint: "wait for it to finish",
		});
		this.name = "AgentBusyError";
	}
}

/** Thrown when a member asks the model too often. */
export class AgentRateLimitedError extends AppError {
	readonly code = "AGENT_RATE_LIMITED" as const;
	override readonly retryable = true;

	constructor(reason: string) {
		super(`agent: ${reason}`);
		this.name = "AgentRateLimitedError";
	}
}
