import { AppError } from "./app-error.js";

/** Thrown when an invite cannot be created from its input. */
export class InvalidInviteError extends AppError {
	readonly code = "INVALID_INVITE" as const;

	constructor(reason: string) {
		super(`invalid invite: ${reason}`);
		this.name = "InvalidInviteError";
	}
}
