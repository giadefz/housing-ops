import type { FailureCode } from "../src/core/errors/codes.js";
import { API_VERSION } from "../src/core/version.js";
import type { Result } from "../src/adapters/primary/shared/result.js";

export interface ProblemDetails {
	type: string;
	title: string;
	status: number;
	detail: string;
	instance: string;
	code: FailureCode;
	hint?: string;
	errors?: Array<{ pointer: string; detail: string }>;
	requestId?: string;
}

export interface ApiResponse<T> {
	status: number;
	result: Result<T>;
	problem: ProblemDetails | null;
}

export async function readApiResponse<T>(
	response: Response,
): Promise<ApiResponse<T>> {
	const body: unknown = await response.json();
	if (isProblem(body)) {
		return {
			status: response.status,
			problem: body,
			result: {
				ok: false,
				version: API_VERSION,
				error: {
					code: body.code,
					message: body.detail,
					...(body.hint === undefined ? {} : { hint: body.hint }),
					...(body.errors === undefined
						? {}
						: {
								details: body.errors.map((issue) => ({
									path: issue.pointer,
									message: issue.detail,
								})),
							}),
				},
			},
		};
	}
	return {
		status: response.status,
		problem: null,
		result: body as Result<T>,
	};
}

function isProblem(value: unknown): value is ProblemDetails {
	return (
		typeof value === "object" &&
		value !== null &&
		"type" in value &&
		"detail" in value &&
		"code" in value &&
		"status" in value &&
		!((value as { ok?: unknown }).ok === true)
	);
}
