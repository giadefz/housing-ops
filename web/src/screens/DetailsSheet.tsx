import { useState } from "preact/hooks";
import {
	marketLabel,
	namesOf,
	placeLabel,
	priceLabel,
	safeUrl,
	specsOf,
	titleOf,
} from "../model/format";
import type { DeckCard, Match } from "../model/types";
import { Dialog } from "../ui/Dialog";
import { CloseIcon, ExternalIcon } from "../ui/Icons";
import { Picture } from "../ui/Picture";

export function DetailsSheet({
	card,
	match,
	onClose,
	onRequestViewing,
	onEnd,
}: {
	card: DeckCard;
	/** Present when somebody else likes this home too. */
	match?: Match;
	onClose: () => void;
	onRequestViewing: () => Promise<void>;
	/** Takes my like back, which ends the match. */
	onEnd: () => void;
}) {
	const { home, viewingRequested } = card;
	const [requesting, setRequesting] = useState(false);
	const [requested, setRequested] = useState(Boolean(viewingRequested));
	const [error, setError] = useState<string>();
	const title = titleOf(home);
	const url = safeUrl(home.url);
	const facts: [string, string][] = [
		["Size", home.sizeM2 ? `${home.sizeM2} m²` : "size not listed"],
		["Rooms", home.rooms ? String(home.rooms) : "not listed"],
		["Bathrooms", home.bathrooms ? String(home.bathrooms) : "not listed"],
		["Energy class", home.energyClass ?? "not listed"],
		...(home.floor === undefined
			? []
			: ([["Floor", String(home.floor)]] as [string, string][])),
	];
	const asking = match?.likedBy.filter((p) => p.viewingRequested) ?? [];

	return (
		<div
			class="scrim"
			onClick={(e) => e.target === e.currentTarget && onClose()}
		>
			<Dialog
				label={`Details of ${title}`}
				className="sheet"
				onClose={onClose}
			>
				<div class="sheet-bar">
					<span class="grip" aria-hidden="true" />
					<button
						type="button"
						class="close"
						aria-label="Close details"
						onClick={onClose}
					>
						<CloseIcon />
					</button>
				</div>
				<div class="sheet-body" tabIndex={0}>
					<div class="cover">
						<Picture photo={home.photos[0]!} />
					</div>
					<p class="sheet-price">
						<strong>{priceLabel(home.price)}</strong>
						<span>
							{marketLabel(home)} • {placeLabel(home)}
						</span>
					</p>
					<h2>{title}</h2>
					<p class="specs">{specsOf(home)}</p>
					{match && (
						<p class="strip">
							{match.closed
								? "This home is off the market."
								: `You and ${namesOf(match.likedBy)} like this home.`}
							{!match.closed &&
								asking.length > 0 &&
								` ${namesOf(asking)} asked for a viewing.`}
						</p>
					)}
					{home.photos[0]?.placeholder && (
						<p class="hint">
							This listing has no photos yet: the picture is a
							drawing.
						</p>
					)}
					{home.photos.length > 1 && (
						<div class="gallery">
							{home.photos.slice(1).map((photo, i) => (
								<div key={i}>
									<Picture photo={photo} />
								</div>
							))}
						</div>
					)}
					<dl class="facts">
						{facts.map(([name, value]) => (
							<div key={name}>
								<dt>{name}</dt>
								<dd>{value}</dd>
							</div>
						))}
					</dl>
					<p class="description">{home.description}</p>
					<div class="sheet-actions">
						{url && (
							<a
								class="secondary"
								href={url}
								target="_blank"
								rel="noopener noreferrer"
							>
								Open listing <ExternalIcon size={20} />
							</a>
						)}
						{!match?.closed && (
							<button
								type="button"
								class="primary"
								disabled={requested || requesting}
								onClick={() => {
									setRequesting(true);
									setError(undefined);
									void onRequestViewing()
										.then(() => setRequested(true))
										.catch((reason: unknown) =>
											setError(
												reason instanceof Error
													? reason.message
													: "Could not request a viewing",
											),
										)
										.finally(() => setRequesting(false));
								}}
							>
								{requested
									? "Viewing requested"
									: "Request viewing"}
							</button>
						)}
						{match && !match.closed && (
							<button
								type="button"
								class="secondary"
								onClick={onEnd}
							>
								Not for me any more
							</button>
						)}
					</div>
					{error && <p class="hint">{error}</p>}
				</div>
			</Dialog>
		</div>
	);
}
