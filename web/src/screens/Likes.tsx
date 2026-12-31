import { placeLabel, priceLabel, titleOf } from "../model/format";
import type { DeckCard } from "../model/types";
import { Logo } from "../ui/Logo";
import { Picture } from "../ui/Picture";

export function Likes({
	cards,
	onOpen,
	onExplore,
}: {
	/** Undefined while the liked homes are being read. */
	cards: DeckCard[] | undefined;
	onOpen: (card: DeckCard) => void;
	onExplore: () => void;
}) {
	return (
		<main class="page">
			<h2 tabIndex={-1}>Liked homes</h2>
			{cards === undefined && <p class="about">Loading…</p>}
			{cards?.length === 0 && (
				<div class="nothing">
					<Logo size={80} />
					<h3>No liked homes yet</h3>
					<p>Homes you like in the deck land here.</p>
					<button type="button" class="primary" onClick={onExplore}>
						Explore homes
					</button>
				</div>
			)}
			{cards !== undefined && cards.length > 0 && (
				<ul class="grid">
					{cards.map((card) => {
						const { home } = card;
						return (
							<li key={home.id}>
								<button
									type="button"
									onClick={() => onOpen(card)}
								>
									<span class="shot">
										<Picture
											photo={home.photos[0]!}
											alt=""
										/>
										{card.viewingRequested && (
											<span class="tag">
												Viewing requested
											</span>
										)}
									</span>
									<span class="body">
										<strong>
											{priceLabel(home.price)}
										</strong>
										<span class="name">
											{titleOf(home)}
										</span>
										<span class="area">
											{placeLabel(home)}
										</span>
									</span>
								</button>
							</li>
						);
					})}
				</ul>
			)}
		</main>
	);
}
