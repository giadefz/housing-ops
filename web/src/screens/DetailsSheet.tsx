import { titleOf } from "../model/format";
import type { DeckCard, Match } from "../model/types";
import { Dialog } from "../ui/Dialog";
import { Gallery } from "../ui/Gallery";
import { HomeDetails } from "../ui/HomeDetails";
import { CloseIcon } from "../ui/Icons";

export function DetailsSheet({
	card,
	match,
	from,
	at,
	onAt,
	covered,
	onZoom,
	onClose,
	onRequestViewing,
	onEnd,
}: {
	card: DeckCard;
	/** Present when somebody else likes this home too. */
	match?: Match;
	/** The card it opens out of, if there is one on screen. */
	from?: DOMRect;
	/** The photo on show. */
	at: number;
	onAt: (at: number) => void;
	/** True while a photo takes the whole screen. */
	covered: boolean;
	onZoom: () => void;
	onClose: () => void;
	onRequestViewing: () => Promise<void>;
	/** Takes my like back, which ends the match. */
	onEnd: () => void;
}) {
	const { home } = card;
	return (
		<Dialog
			label={`Details of ${titleOf(home)}`}
			className={from ? "sheet grown" : "sheet"}
			from={from}
			covered={covered}
			onClose={onClose}
			onKeyDown={(event) => {
				const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
				if (by && home.photos[at + by]) onAt(at + by);
			}}
		>
			<button
				type="button"
				class="close"
				aria-label="Close details"
				onClick={onClose}
			>
				<CloseIcon />
			</button>
			<Gallery photos={home.photos} at={at} onAt={onAt} onZoom={onZoom} />
			<HomeDetails
				card={card}
				match={match}
				onRequestViewing={onRequestViewing}
				onEnd={onEnd}
			/>
		</Dialog>
	);
}
