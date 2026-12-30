import type { ZodError } from "zod";
import { issueDetails } from "../../../core/errors/details.js";
import { fail, type FailResult } from "./result.js";

/** Builds the structured VALIDATION failure for schema issues. */
export function validationFailure(error: ZodError): FailResult {
	return fail({
		code: "VALIDATION",
		message: "validation failed",
		details: issueDetails(error.issues),
	});
}
