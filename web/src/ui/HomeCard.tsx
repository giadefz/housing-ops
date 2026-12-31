import { useLayoutEffect, useRef } from "preact/hooks";
import {
	chipsOf,
	marketLabel,
	placeLabel,
	priceLabel,
	titleOf,
} from "../model/format";
import { bikeLabel, kmLabel } from "../model/trip";
import type { Choice, DeckCard } from "../model/types";
import { ChevronIcon } from "./Icons";
import { Picture } from "./Picture";
import { useTrip } from "./useTrip";

export type Action = Choice;
export type CardRole = "under" | "top" | "leaving";

interface Props {
	card: DeckCard;
	role: CardRole;
	/** The vote a leaving card is flying away with, or the one an undone card comes back from. */
	action?: Action;
	/** The photo on show. */
	at: number;
	onAt: (at: number) => void;
	onOpen: (from: HTMLElement) => void;
	onGone?: () => void;
}

export function HomeCard({
	card,
	role,
	action,
	at,
	onAt,
	onOpen,
	onGone,
}: Props) {
	const { home } = card;
	const element = useRef<HTMLElement>(null);
	const photo = home.photos[at] ?? home.photos[0]!;
	const count = home.photos.length;
	const title = titleOf(home);
	// Only the home being looked at asks for its road.
	const { km, bike } = useTrip(home.position, role === "top");
	const chips = [
		...(km === undefined ? [] : [`${kmLabel(km)} away`]),
		...(bike ? [bikeLabel(bike)] : []),
		...chipsOf(home),
	];

	// A leaving card keeps the place the finger left it; any other starts clean.
	useLayoutEffect(() => {
		if (role !== "leaving") element.current?.removeAttribute("style");
	}, [role]);

	const step = (by: number) =>
		onAt(Math.min(count - 1, Math.max(0, at + by)));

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
			<button
				type="button"
				class="open"
				aria-label={`Details of ${title}`}
				onClick={() => onOpen(element.current!)}
			/>
			{photo.placeholder && <span class="no-photo">No photos yet</span>}
			<div class="info">
				<p class="where">
					<span class="price">{priceLabel(home.price)}</span>
					{marketLabel(home)} • {placeLabel(home)}
				</p>
				<h2>{title}</h2>
				<ul class="chips">
					{chips.map((chip) => (
						<li key={chip}>{chip}</li>
					))}
				</ul>
				{home.description && <p class="about">{home.description}</p>}
			</div>
			<span class="stamp like" aria-hidden="true">
				LIKE
			</span>
			<span class="stamp pass" aria-hidden="true">
				PASS
			</span>
			<span class="stamp favourite" aria-hidden="true">
				FAVOURITE
			</span>
		</article>
	);
}
