import { AppError } from "./app-error.js";

/** Thrown when a publisher command fails to deliver an event. */
export class PublisherError extends AppError {
	readonly code = "PUBLISHER_ERROR" as const;

	constructor(publisher: string, reason: string, cause?: unknown) {
		super(`publisher ${publisher}: ${reason}`, {
			cause,
			hint: "the publisher command must read the event on stdin and exit 0",
		});
		this.name = "PublisherError";
	}
}
