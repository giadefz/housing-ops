import { useState } from "preact/hooks";
import {
	checkLabel,
	dateLabel,
	factsOf,
	marketLabel,
	namesOf,
	placeLabel,
	priceLabel,
	priceMove,
	safeUrl,
	titleOf,
} from "../model/format";
import type { DeckCard, Match, Note } from "../model/types";
import { EircodeButton } from "./EircodeButton";
import { ExternalIcon } from "./Icons";
import { MiniMap } from "./MiniMap";
import { TripLine } from "./TripLine";

/** Everything there is to read about a home, and what can be done about it. */
export function HomeDetails({
	card,
	match,
	map = true,
	onRequestViewing,
	onEnd,
}: {
	card: DeckCard;
	/** Present when somebody else likes this home too. */
	match?: Match;
	/** False while the map is not worth reading yet. */
	map?: boolean;
	onRequestViewing: () => Promise<void>;
	/** Takes my like back, which ends the match. */
	onEnd?: () => void;
}) {
	const { home, viewingRequested, checks = [], notes = [] } = card;
	const { prices = [] } = home;
	const [requesting, setRequesting] = useState(false);
	const [requested, setRequested] = useState(Boolean(viewingRequested));
	const [error, setError] = useState<string>();
	const title = titleOf(home);
	const url = safeUrl(home.url);
	const asking = match?.likedBy.filter((p) => p.viewingRequested) ?? [];

	return (
		<div class="details" tabIndex={0}>
			<p class="sheet-price">
				<strong>{priceLabel(home.price)}</strong>
				<span>
					{[marketLabel(home), placeLabel(home), priceMove(home)]
						.filter(Boolean)
						.join(" • ")}
				</span>
			</p>
			<h2>{title}</h2>
			{home.eircodes?.map((code) => (
				<EircodeButton key={code} code={code} />
			))}
			<TripLine to={home.position} />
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
					This listing has no photos yet: the picture is a drawing.
				</p>
			)}
			<dl class="facts">
				{factsOf(home).map(([name, value]) => (
					<div key={name}>
						<dt>{name}</dt>
						<dd
							class={
								name === "Price per m²"
									? `per-m2 ${home.areaPrice?.level ?? ""}`
									: undefined
							}
						>
							{value}
						</dd>
					</div>
				))}
			</dl>
			{map && home.position && (
				<MiniMap position={home.position} title={title} />
			)}
			{prices.length > 1 && (
				<section>
					<h3>Price history</h3>
					<ul class="plain">
						{prices.map(({ amount, since }) => (
							<li key={since}>
								{priceLabel({ ...home.price, amount })} since{" "}
								{dateLabel(since)}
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
						{requested ? "Viewing requested" : "Request viewing"}
					</button>
				)}
				{onEnd && match && !match.closed && (
					<button type="button" class="secondary" onClick={onEnd}>
						Not for me any more
					</button>
				)}
			</div>
			{error && <p class="hint">{error}</p>}
		</div>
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
