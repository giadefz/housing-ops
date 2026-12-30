import { priceLabel, titleOf } from "../model/format";
import type { Match } from "../model/types";
import { StarIcon } from "../ui/Icons";
import { Picture } from "../ui/Picture";
import { Empty } from "./Empty";

function status(match: Match): string | undefined {
	if (match.viewingRequested) return "Viewing requested";
	if (!match.opened) return "New";
	return match.last ? "Chatting" : undefined;
}

function starOf(match: Match, partner: string): string | undefined {
	const { mineFavourite: mine, theirFavourite: theirs } = match;
	if (mine && theirs) return "Both favourites";
	if (mine) return "Your favourite";
	return theirs ? `${partner}'s favourite` : undefined;
}

export function MatchGrid({
	matches,
	partner,
	onOpen,
	onExplore,
}: {
	matches: Match[];
	partner: string;
	onOpen: (id: string) => void;
	onExplore: () => void;
}) {
	return (
		<main class="page">
			<h2 tabIndex={-1}>Matches</h2>
			{matches.length === 0 && (
				<Empty
					title="No matches yet"
					text="A home lands here when you both like it."
					onExplore={onExplore}
				/>
			)}
			<ul class="grid">
				{matches.map((match) => {
					const { id, home } = match;
					const label = status(match);
					const star = starOf(match, partner);
					return (
						<li key={id}>
							<button
								type="button"
								data-thread={id}
								onClick={() => onOpen(id)}
							>
								<span class="shot">
									<Picture photo={home.photos[0]!} alt="" />
									{label && (
										<span
											class={
												label === "New"
													? "tag new"
													: "tag"
											}
										>
											{label}
										</span>
									)}
								</span>
								<span class="body">
									<strong>{priceLabel(home.price)}</strong>
									<span class="name">{titleOf(home)}</span>
									<span class="area">
										{home.area ?? home.locality}
									</span>
									{star && (
										<span class="star-by">
											<StarIcon size={16} />
											{star}
										</span>
									)}
								</span>
							</button>
						</li>
					);
				})}
			</ul>
		</main>
	);
}
