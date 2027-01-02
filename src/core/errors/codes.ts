/** Every stable wire failure code mapped to its category. Single source for both. */
export const CATEGORY_BY_CODE = {
	VALIDATION: "validation",
	USAGE: "validation",
	UNKNOWN_COMMAND: "validation",
	INVALID_DWELLING: "validation",
	INVALID_LISTING: "validation",
	INVALID_VERDICT: "validation",
	INVALID_PROFILE_VALUE: "validation",
	INVALID_INVITE: "validation",
	CONFIG_ERROR: "validation",
	OFFER_NOT_FOUND: "not_found",
	PROFILE_NOT_FOUND: "not_found",
	PROFILE_PATH_NOT_FOUND: "not_found",
	FILTER_NOT_FOUND: "not_found",
	PROVIDER_NOT_FOUND: "not_found",
	CONFIG_NOT_FOUND: "not_found",
	WORKSPACE_NOT_INITIALIZED: "not_found",
	ROUTE_NOT_FOUND: "not_found",
	INVALID_TRANSITION: "conflict",
	PROFILE_EXISTS: "conflict",
	INSTANCE_EXISTS: "conflict",
	CONFLICT: "conflict",
	UNAUTHENTICATED: "unauthenticated",
	FORBIDDEN: "forbidden",
	INTERFACE_DISABLED: "forbidden",
	METHOD_NOT_ALLOWED: "method_not_allowed",
	PROVIDER_ERROR: "upstream",
	AGENT_ERROR: "upstream",
	AGENT_BUSY: "conflict",
	AGENT_RATE_LIMITED: "rate_limited",
	OFFER_NOT_IN_FEED: "not_found",
	AGENT_UNAVAILABLE: "unavailable",
	PUBLISHER_ERROR: "upstream",
	STORAGE_UNAVAILABLE: "unavailable",
	INTERNAL_ERROR: "internal",
} as const;

/** A stable machine-readable failure code. */
export type FailureCode = keyof typeof CATEGORY_BY_CODE;

/** The meaning of an error, derived from the code table. */
export type ErrorCategory = (typeof CATEGORY_BY_CODE)[FailureCode];

/** All failure codes, in table order. */
export const FAILURE_CODES = Object.keys(CATEGORY_BY_CODE) as FailureCode[];

/** Reads the category for a failure code from the compile-time table. */
export function categoryOf(code: FailureCode): ErrorCategory {
	return CATEGORY_BY_CODE[code];
}
