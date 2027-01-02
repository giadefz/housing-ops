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
import type { Check, DeckCard, Home, Match, Note } from "../model/types";
import { EircodeButton } from "./EircodeButton";
import { ExternalIcon } from "./Icons";
import { MiniMap } from "./MiniMap";
import { OfferActions } from "./OfferActions";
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
	const viewing = useViewing(Boolean(viewingRequested), onRequestViewing);
	const title = titleOf(home);
	const url = safeUrl(home.url);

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
			{match && <MatchStrip match={match} />}
			{home.photos[0]?.placeholder && (
				<p class="hint">
					This listing has no photos yet: the picture is a drawing.
				</p>
			)}
			<Facts home={home} />
			{map && home.position && (
				<MiniMap position={home.position} title={title} />
			)}
			{prices.length > 1 && <PriceHistory home={home} prices={prices} />}
			{checks.length > 0 && <Checks checks={checks} />}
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
						disabled={viewing.requested || viewing.busy}
						onClick={viewing.request}
					>
						{viewing.requested
							? "Viewing requested"
							: "Request viewing"}
					</button>
				)}
				<OfferActions card={card} />
				{onEnd && match && !match.closed && (
					<button type="button" class="secondary" onClick={onEnd}>
						Not for me any more
					</button>
				)}
			</div>
			{viewing.error && <p class="hint">{viewing.error}</p>}
		</div>
	);
}

/** Asking for a viewing: once, and saying what went wrong. */
function useViewing(already: boolean, ask: () => Promise<void>) {
	const [busy, setBusy] = useState(false);
	const [requested, setRequested] = useState(already);
	const [error, setError] = useState<string>();
	const request = () => {
		setBusy(true);
		setError(undefined);
		void ask()
			.then(() => setRequested(true))
			.catch((reason: unknown) =>
				setError(
					reason instanceof Error
						? reason.message
						: "Could not request a viewing",
				),
			)
			.finally(() => setBusy(false));
	};
	return { busy, requested, error, request };
}

/** Who else likes this home, and who asked to see it. */
function MatchStrip({ match: { closed, likedBy } }: { match: Match }) {
	const asking = likedBy.filter((person) => person.viewingRequested);
	return (
		<p class="strip">
			{closed
				? "This home is off the market."
				: `You and ${namesOf(likedBy)} like this home.`}
			{!closed &&
				asking.length > 0 &&
				` ${namesOf(asking)} asked for a viewing.`}
		</p>
	);
}

function Facts({ home }: { home: Home }) {
	return (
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
	);
}

function PriceHistory({
	home,
	prices,
}: {
	home: Home;
	prices: NonNullable<Home["prices"]>;
}) {
	return (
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
	);
}

/** How the home does against the rules of the profile. */
function Checks({ checks }: { checks: Check[] }) {
	return (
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
