import { createContext } from "preact";
import { useContext, useId, useRef, useState } from "preact/hooks";
import type { DeckCard } from "../model/types";
import { doneMessage, type UiExtension } from "../model/uiExtension";

/** The buttons the instance adds to every home, and how one is run. */
export const OfferActionsContext = createContext<{
	extensions: UiExtension[];
	run: (card: DeckCard, extension: UiExtension) => Promise<void>;
}>({ extensions: [], run: async () => {} });

export function OfferActions({ card }: { card: DeckCard }) {
	const { extensions } = useContext(OfferActionsContext);
	return extensions.map((extension) => (
		<OfferAction key={extension.id} card={card} extension={extension} />
	));
}

function OfferAction({
	card,
	extension,
}: {
	card: DeckCard;
	extension: UiExtension;
}) {
	const { label, description, variant = "secondary" } = extension;
	const { busy, done, error, press } = useOfferAction(card, extension);
	const about = useId();
	return (
		<div class="offer-action">
			<button
				type="button"
				class={variant === "primary" ? "primary" : "secondary"}
				disabled={busy}
				aria-busy={busy}
				aria-describedby={description && about}
				onClick={press}
			>
				{busy ? `${label}…` : label}
			</button>
			{/* Always there: a screen reader says what changes inside it. */}
			<p role="status">{done}</p>
			{error && <p role="alert">{error}</p>}
			{description && <p id={about}>{description}</p>}
		</div>
	);
}

/** One press at a time, and what came of it. */
function useOfferAction(card: DeckCard, extension: UiExtension) {
	const { run } = useContext(OfferActionsContext);
	const [busy, setBusy] = useState(false);
	const [done, setDone] = useState<string>();
	const [error, setError] = useState<string>();
	/** A second press can come before the button is drawn as disabled. */
	const running = useRef(false);

	const press = async () => {
		if (running.current) return;
		running.current = true;
		setBusy(true);
		setDone(undefined);
		setError(undefined);
		try {
			await run(card, extension);
			setDone(doneMessage(extension));
		} catch (reason) {
			setError(
				reason instanceof Error
					? reason.message
					: `${extension.label} did not work`,
			);
		} finally {
			running.current = false;
			setBusy(false);
		}
	};
	return { busy, done, error, press: () => void press() };
}
