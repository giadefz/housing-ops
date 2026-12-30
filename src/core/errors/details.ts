/** One structured detail about an error, e.g. a validation issue. */
export interface ErrorDetail {
	path: string;
	message: string;
}

/** Minimal Zod-like issue shape used to avoid a zod type dependency in core errors. */
interface IssueLike {
	path: ReadonlyArray<PropertyKey>;
	message: string;
}

/** Converts schema issues into path/message error details. */
export function issueDetails(issues: ReadonlyArray<IssueLike>): ErrorDetail[] {
	return issues.map((issue) => ({
		path: issue.path.map((segment) => String(segment)).join("."),
		message: issue.message,
	}));
}
