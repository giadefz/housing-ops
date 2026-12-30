import { AppError, type AppErrorOptions } from "./app-error.js";

/** Thrown when a dotted profile path does not resolve. */
export class ProfilePathError extends AppError {
	readonly code = "PROFILE_PATH_NOT_FOUND" as const;

	constructor(path: string) {
		super(`profile path not found: ${path}`);
		this.name = "ProfilePathError";
	}
}

/** Thrown when a profile write would produce an invalid profile. */
export class InvalidProfileValueError extends AppError {
	readonly code = "INVALID_PROFILE_VALUE" as const;

	constructor(detail: string, options?: AppErrorOptions) {
		super(`invalid profile value: ${detail}`, options);
		this.name = "InvalidProfileValueError";
	}
}

/** Thrown when a member has no profile yet. */
export class ProfileNotFoundError extends AppError {
	readonly code = "PROFILE_NOT_FOUND" as const;

	constructor(memberId: string) {
		super(`profile not initialized for member ${memberId}`, {
			hint: "create a profile first",
		});
		this.name = "ProfileNotFoundError";
	}
}

/** Thrown when creating a profile for a member that already has one. */
export class ProfileExistsError extends AppError {
	readonly code = "PROFILE_EXISTS" as const;

	constructor(memberId: string) {
		super(`profile already exists for member ${memberId}`);
		this.name = "ProfileExistsError";
	}
}
