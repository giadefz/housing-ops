import { namesOf, priceLabel, titleOf } from "../model/format";
import type { Match } from "../model/types";
import { Logo } from "../ui/Logo";
import { Picture } from "../ui/Picture";

function statusOf({ card, closed, likedBy }: Match): string | undefined {
	if (closed) return "Off the market";
	if (card.viewingRequested || likedBy.some((p) => p.viewingRequested))
		return "Viewing requested";
	return undefined;
}

export function Matches({
	matches,
	onOpen,
	onExplore,
}: {
	matches: Match[];
	onOpen: (match: Match) => void;
	onExplore: () => void;
}) {
	return (
		<main class="page">
			<h2 tabIndex={-1}>Matches</h2>
			{matches.length === 0 && (
				<div class="nothing">
					<Logo size={80} />
					<h3>No matches yet</h3>
					<p>A home lands here when you both like it.</p>
					<button type="button" class="primary" onClick={onExplore}>
						Explore homes
					</button>
				</div>
			)}
			<ul class="grid">
				{matches.map((match) => {
					const { home } = match.card;
					const status = statusOf(match);
					return (
						<li key={home.id}>
							<button type="button" onClick={() => onOpen(match)}>
								<span class="shot">
									<Picture photo={home.photos[0]!} alt="" />
									{status && (
										<span class="tag">{status}</span>
									)}
								</span>
								<span class="body">
									<strong>{priceLabel(home.price)}</strong>
									<span class="name">{titleOf(home)}</span>
									<span class="area">
										With {namesOf(match.likedBy)}
									</span>
								</span>
							</button>
						</li>
					);
				})}
			</ul>
		</main>
	);
}
