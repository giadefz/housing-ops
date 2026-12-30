import { AppError } from "./app-error.js";

/** Thrown when a config file is present but cannot be parsed or validated. */
export class ConfigError extends AppError {
	readonly code = "CONFIG_ERROR" as const;

	constructor(reason: string, cause?: unknown) {
		super(`invalid config: ${reason}`, {
			cause,
			hint: "check the shared config",
		});
		this.name = "ConfigError";
	}
}

/** Thrown when the store has no shared config yet. */
export class ConfigNotFoundError extends AppError {
	readonly code = "CONFIG_NOT_FOUND" as const;

	constructor() {
		super("config not initialized", {
			hint: "initialize the instance first",
		});
		this.name = "ConfigNotFoundError";
	}
}
