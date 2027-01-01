import { useLayoutEffect, useRef, useState } from "preact/hooks";
import {
	chipsOf,
	marketLabel,
	perM2OfArea,
	placeLabel,
	priceLabel,
	titleOf,
} from "../model/format";
import { bikeLabel, kmLabel } from "../model/trip";
import type { Choice, DeckCard, Home, Photo } from "../model/types";
import { expand } from "./expand";
import { Thumbs } from "./Gallery";
import { HomeDetails } from "./HomeDetails";
import { ChevronIcon } from "./Icons";
import { Picture } from "./Picture";
import { useTrip } from "./useTrip";

export type CardRole = "under" | "top" | "leaving";

interface Props {
	card: DeckCard;
	role: CardRole;
	/** The vote a leaving card is flying away with, or the one an undone card comes back from. */
	action?: Choice;
	/** The photo on show. */
	at: number;
	onAt: (at: number) => void;
	/** The photo takes the whole screen. */
	onZoom: () => void;
	/** Everything about the home is already beside the card. */
	wide: boolean;
	onRequestViewing: () => Promise<void>;
	onGone?: () => void;
}

export function HomeCard({
	card,
	role,
	action,
	at,
	onAt,
	onZoom,
	wide,
	onRequestViewing,
	onGone,
}: Props) {
	const { home } = card;
	const element = useRef<HTMLElement>(null);
	/** The map and its tiles wait for somebody who goes down to the details. */
	const [reading, setReading] = useState(false);
	const photo = home.photos[at] ?? home.photos[0]!;
	const count = home.photos.length;
	const title = titleOf(home);
	// Only the home being looked at asks for its road.
	const trip = useTrip(home.position, role === "top");

	// A leaving card keeps the place the finger left it; any other starts clean.
	useLayoutEffect(() => {
		if (role !== "leaving") element.current?.removeAttribute("style");
	}, [role]);

	const classes = ["card", role];
	if (role === "leaving" && action) classes.push(`leave-${action}`);
	if (role === "top" && action) classes.push(`back-${action}`);

	return (
		<article
			ref={element}
			class={classes.join(" ")}
			data-home={home.id}
			inert={role !== "top"}
			aria-hidden={role !== "top"}
			aria-label={title}
			onAnimationEnd={(event) => {
				if (event.target === event.currentTarget && role === "leaving")
					onGone?.();
			}}
		>
			<div class="scroll" onScroll={() => !reading && setReading(true)}>
				<div class="face">
					<CardPhoto
						photo={photo}
						at={at}
						count={count}
						onAt={onAt}
					/>
					<button
						type="button"
						class="open"
						aria-label={
							wide
								? `Zoom the photo of ${title}`
								: `Details of ${title}`
						}
						onClick={() =>
							wide ? onZoom() : expand(element.current)
						}
					/>
					{photo.placeholder && (
						<span class="no-photo">No photos yet</span>
					)}
					<CardWords home={home} distance={trip} />
				</div>
				{role !== "under" && !wide && (
					<div class="more">
						<Thumbs
							photos={home.photos}
							at={at}
							onAt={(i) => {
								onAt(i);
								onZoom();
							}}
						/>
						<HomeDetails
							card={card}
							map={reading}
							onRequestViewing={onRequestViewing}
						/>
					</div>
				)}
			</div>
			<Stamps />
		</article>
	);
}

/** The photo on show. A tap on either half of it turns to the next or the last one. */
function CardPhoto({
	photo,
	at,
	count,
	onAt,
}: {
	photo: Photo;
	at: number;
	count: number;
	onAt: (at: number) => void;
}) {
	const step = (by: number) =>
		onAt(Math.min(count - 1, Math.max(0, at + by)));
	return (
		<div class="photo">
			<Picture photo={photo} />
			{count > 1 && (
				<>
					<button
						type="button"
						class="half left"
						aria-label={`Previous photo, showing ${at + 1} of ${count}`}
						onClick={() => step(-1)}
					>
						{at > 0 && <ChevronIcon back />}
					</button>
					<button
						type="button"
						class="half right"
						aria-label={`Next photo, showing ${at + 1} of ${count}`}
						onClick={() => step(1)}
					>
						{at < count - 1 && <ChevronIcon />}
					</button>
				</>
			)}
		</div>
	);
}

/** What the card says over its photo. */
function CardWords({
	home,
	distance: { km, bike },
}: {
	home: Home;
	distance: ReturnType<typeof useTrip>;
}) {
	const perM2 = perM2OfArea(home);
	const chips = [
		...(km === undefined ? [] : [`${kmLabel(km)} away`]),
		...(bike ? [bikeLabel(bike)] : []),
		...chipsOf(home),
	];
	return (
		<div class="info">
			<p class="where">
				<span class="price">{priceLabel(home.price)}</span>
				{marketLabel(home)} • {placeLabel(home)}
			</p>
			<h2>{titleOf(home)}</h2>
			<ul class="chips">
				{perM2 && (
					<li class={`per-m2 ${home.areaPrice?.level ?? ""}`}>
						{perM2}
					</li>
				)}
				{chips.map((chip) => (
					<li key={chip}>{chip}</li>
				))}
			</ul>
			{home.description && <p class="about">{home.description}</p>}
		</div>
	);
}

/** The word that shows up while the card is pulled or flies away. */
function Stamps() {
	return (
		<>
			{["like", "pass", "favourite"].map((vote) => (
				<span key={vote} class={`stamp ${vote}`} aria-hidden="true">
					{vote.toUpperCase()}
				</span>
			))}
		</>
	);
}
