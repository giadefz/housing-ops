import { placeLabel, priceLabel, titleOf } from "../model/format";
import type { Home, Match } from "../model/types";
import { StarIcon } from "../ui/Icons";
import { Picture } from "../ui/Picture";

/** The homes in common. Matches and Chat show the same list with a different second line. */
export function MatchList({
	heading,
	matches,
	preview,
	onOpen,
}: {
	heading: string;
	matches: Match[];
	preview?: string;
	onOpen: (home: Home) => void;
}) {
	return (
		<main class="page">
			<h2>{heading}</h2>
			{matches.length === 0 ? (
				<p class="empty">
					No matches yet. A home lands here when you both like it.
				</p>
			) : (
				<ul class="rows">
					{matches.map(({ id, home, mineFavourite }) => (
						<li key={id}>
							<button type="button" onClick={() => onOpen(home)}>
								<span class="thumb">
									<Picture photo={home.photos[0]!} />
								</span>
								<span class="text">
									<strong>{titleOf(home)}</strong>
									<span>
										{placeLabel(home)} —{" "}
										{priceLabel(home.price)}
									</span>
									{preview && <em>{preview}</em>}
								</span>
								{mineFavourite && (
									<span class="fav">
										<StarIcon size={20} />
										<span class="sr-only">
											Your favourite
										</span>
									</span>
								)}
							</button>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
