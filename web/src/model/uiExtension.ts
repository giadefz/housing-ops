/** A button the instance adds to the app, and the request it stands for. */
export interface UiExtension {
	id: string;
	/** Where it is drawn. */
	slot: "offer-actions";
	label: string;
	description?: string;
	variant?: "primary" | "secondary";
	successMessage?: string;
	action: {
		method: "POST";
		/** On this origin. `:offerId` stands for the home it is pressed on. */
		path: string;
		body?: unknown;
	};
}

/** What a newer server may add is left out: another slot, another method, another origin. */
export function isKnownExtension({ slot, action }: UiExtension): boolean {
	return (
		slot === "offer-actions" &&
		action.method === "POST" &&
		/^\/(?![/\\])/.test(action.path)
	);
}

export const actionPath = ({ action }: UiExtension, offerId: string): string =>
	action.path.replaceAll(":offerId", () => encodeURIComponent(offerId));

export const doneMessage = ({ successMessage, label }: UiExtension): string =>
	successMessage || `${label} done.`;
