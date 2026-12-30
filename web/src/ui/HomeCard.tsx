import { useLayoutEffect, useRef, useState } from "preact/hooks";
import {
	marketLabel,
	placeLabel,
	priceLabel,
	specsOf,
	titleOf,
} from "../model/format";
import type { Choice, DeckCard } from "../model/types";
import { PartnerStrip } from "./PartnerStrip";
import { Picture } from "./Picture";

export type Action = Choice | "boost";
export type CardRole = "under" | "top" | "leaving";

interface Props {
	card: DeckCard;
	role: CardRole;
	partnerName: string;
	/** The vote a leaving card is flying away with, or the one an undone card comes back from. */
	action?: Action;
	returning?: boolean;
	onDetails: () => void;
	onGone?: () => void;
}

export function HomeCard({
	card,
	role,
	partnerName,
	action,
	returning,
	onDetails,
	onGone,
}: Props) {
	const { home, partner } = card;
	const [shown, setShown] = useState(0);
	const element = useRef<HTMLElement>(null);
	const photo = home.photos[shown] ?? home.photos[0]!;
	const count = home.photos.length;
	const title = titleOf(home);

	// A leaving card keeps the place the finger left it; any other starts clean.
	useLayoutEffect(() => {
		if (role !== "leaving") element.current?.removeAttribute("style");
	}, [role]);

	const step = (by: number) =>
		setShown((i) => Math.min(count - 1, Math.max(0, i + by)));

	const classes = ["card", role];
	if (role === "leaving" && action) classes.push(`leave-${action}`);
	if (role === "top" && returning && action) classes.push(`back-${action}`);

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
						<div class="ticks" aria-hidden="true">
							{home.photos.map((_, i) => (
								<span key={i} class={i === shown ? "on" : ""} />
							))}
						</div>
						<button
							type="button"
							class="half left"
							aria-label={`Previous photo, showing ${shown + 1} of ${count}`}
							onClick={() => step(-1)}
						/>
						<button
							type="button"
							class="half right"
							aria-label={`Next photo, showing ${shown + 1} of ${count}`}
							onClick={() => step(1)}
						/>
					</>
				)}
				{photo.placeholder && (
					<span class="no-photo">No photos yet</span>
				)}
				<div class="caption">
					<span class="price">{priceLabel(home.price)}</span>
					<span class="where">
						{marketLabel(home)} • {placeLabel(home)}
					</span>
				</div>
			</div>
			<div class="info">
				<h2>{title}</h2>
				<p class="specs">{specsOf(home)}</p>
				{partner && (
					<PartnerStrip signal={partner} name={partnerName} />
				)}
				<button
					type="button"
					class="open"
					aria-label={`Details of ${title}`}
					onClick={onDetails}
				/>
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
