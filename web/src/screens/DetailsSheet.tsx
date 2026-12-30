import { useState } from "preact/hooks";
import {
	checkLabel,
	dateLabel,
	factsOf,
	mapOf,
	marketLabel,
	namesOf,
	placeLabel,
	priceLabel,
	priceMove,
	safeUrl,
	titleOf,
} from "../model/format";
import type { DeckCard, Match, Note } from "../model/types";
import { Dialog } from "../ui/Dialog";
import { Gallery } from "../ui/Gallery";
import { CloseIcon, ExternalIcon } from "../ui/Icons";
import { PhotoViewer } from "../ui/PhotoViewer";

export function DetailsSheet({
	card,
	match,
	zoomed,
	onZoom,
	onClose,
	onRequestViewing,
	onEnd,
}: {
	card: DeckCard;
	/** Present when somebody else likes this home too. */
	match?: Match;
	/** True while a photo takes the whole screen. */
	zoomed: boolean;
	onZoom: (zoomed: boolean) => void;
	onClose: () => void;
	onRequestViewing: () => Promise<void>;
	/** Takes my like back, which ends the match. */
	onEnd: () => void;
}) {
	const { home, viewingRequested, checks = [], notes = [] } = card;
	const { prices = [] } = home;
	const [requesting, setRequesting] = useState(false);
	const [requested, setRequested] = useState(Boolean(viewingRequested));
	const [error, setError] = useState<string>();
	const title = titleOf(home);
	const url = safeUrl(home.url);
	const map = mapOf(home);
	const [at, setAt] = useState(0);
	const asking = match?.likedBy.filter((p) => p.viewingRequested) ?? [];

	return (
		<>
			<Dialog
				label={`Details of ${title}`}
				className="sheet"
				covered={zoomed}
				onClose={onClose}
				onKeyDown={(event) => {
					const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
					if (by && home.photos[at + by]) setAt(at + by);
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
				<Gallery
					photos={home.photos}
					at={at}
					onAt={setAt}
					onZoom={() => onZoom(true)}
				/>
				<div class="sheet-body" tabIndex={0}>
					<p class="sheet-price">
						<strong>{priceLabel(home.price)}</strong>
						<span>
							{[
								marketLabel(home),
								placeLabel(home),
								priceMove(home),
							]
								.filter(Boolean)
								.join(" • ")}
						</span>
					</p>
					<h2>{title}</h2>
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
					<dl class="facts">
						{factsOf(home).map(([name, value]) => (
							<div key={name}>
								<dt>{name}</dt>
								<dd>{value}</dd>
							</div>
						))}
					</dl>
					{map && (
						<section class="map">
							<iframe
								src={map.frame}
								title={`Map around ${title}`}
								loading="lazy"
								referrerpolicy="no-referrer"
								tabIndex={-1}
							/>
							<a
								href={map.page}
								target="_blank"
								rel="noopener noreferrer"
							>
								Open the big map <ExternalIcon size={16} />
							</a>
						</section>
					)}
					{prices.length > 1 && (
						<section>
							<h3>Price history</h3>
							<ul class="plain">
								{prices.map(({ amount, since }) => (
									<li key={since}>
										{priceLabel({ ...home.price, amount })}{" "}
										since {dateLabel(since)}
									</li>
								))}
							</ul>
						</section>
					)}
					{checks.length > 0 && (
						<section>
							<h3>Against your profile</h3>
							<ul class="checks">
								{checks.map((check) => (
									<li key={check.rule} class={check.outcome}>
										{checkLabel(check)}
									</li>
								))}
							</ul>
						</section>
					)}
					{notes.length > 0 && (
						<section>
							<h3>Your agent's notes</h3>
							{notes.map((note) => (
								<NoteCard key={note.id} note={note} />
							))}
						</section>
					)}
					<section>
						<h3>Description</h3>
						<p class="description">
							{home.description ||
								"This listing was saved without its description: open it to read the text."}
						</p>
					</section>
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
			{zoomed && (
				<PhotoViewer
					photos={home.photos}
					at={at}
					onAt={setAt}
					onClose={() => onZoom(false)}
				/>
			)}
		</>
	);
}

function NoteCard({ note }: { note: Note }) {
	const lists: [string, string[]][] = [
		["For", note.pros],
		["Against", note.cons],
		["Watch out", note.redFlags],
	];
	return (
		<article class="note">
			<p>
				<b>{note.verdict}</b> • {dateLabel(note.writtenAt)}
			</p>
			{[note.reason, note.priceAssessment, note.recommendation]
				.filter(Boolean)
				.map((text) => (
					<p key={text}>{text}</p>
				))}
			{lists
				.filter(([, items]) => items.length > 0)
				.map(([name, items]) => (
					<p key={name}>
						<b>{name}:</b> {items.join("; ")}
					</p>
				))}
		</article>
	);
}
