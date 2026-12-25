import {
	marketLabel,
	placeLabel,
	priceLabel,
	safeUrl,
	specsOf,
	titleOf,
} from "../model/format";
import type { DeckCard } from "../model/types";
import { Dialog } from "../ui/Dialog";
import { CloseIcon, ExternalIcon } from "../ui/Icons";
import { PartnerStrip } from "../ui/PartnerStrip";
import { Picture } from "../ui/Picture";

export function DetailsSheet({
	card,
	partnerName,
	onClose,
}: {
	card: DeckCard;
	partnerName: string;
	onClose: () => void;
}) {
	const { home, partner } = card;
	const title = titleOf(home);
	const url = safeUrl(home.url);
	const facts: [string, string][] = [
		["Size", home.sizeM2 ? `${home.sizeM2} m²` : "size not listed"],
		["Rooms", home.rooms ? String(home.rooms) : "not listed"],
		["Bathrooms", home.bathrooms ? String(home.bathrooms) : "not listed"],
		["Energy class", home.energyClass ?? "not listed"],
	];

	return (
		<div
			class="scrim"
			onClick={(e) => e.target === e.currentTarget && onClose()}
		>
			<Dialog
				label={`Details of ${title}`}
				className="sheet"
				onClose={onClose}
			>
				<div class="sheet-bar">
					<span class="grip" aria-hidden="true" />
					<button
						type="button"
						class="close"
						aria-label="Close details"
						onClick={onClose}
					>
						<CloseIcon />
					</button>
				</div>
				<div class="sheet-body" tabIndex={0}>
					<div class="cover">
						<Picture photo={home.photos[0]!} />
					</div>
					<p class="sheet-price">
						<strong>{priceLabel(home.price)}</strong>
						<span>
							{marketLabel(home)} • {placeLabel(home)}
						</span>
					</p>
					<h2>{title}</h2>
					<p class="specs">{specsOf(home)}</p>
					{partner && (
						<PartnerStrip signal={partner} name={partnerName} />
					)}
					{home.photos[0]?.placeholder && (
						<p class="hint">
							This listing has no photos yet: the picture is a
							drawing.
						</p>
					)}
					{home.photos.length > 1 && (
						<div class="gallery">
							{home.photos.slice(1).map((photo, i) => (
								<div key={i}>
									<Picture photo={photo} />
								</div>
							))}
						</div>
					)}
					<dl class="facts">
						{facts.map(([name, value]) => (
							<div key={name}>
								<dt>{name}</dt>
								<dd>{value}</dd>
							</div>
						))}
					</dl>
					<p class="description">{home.description}</p>
					{url && (
						<a
							class="primary"
							href={url}
							target="_blank"
							rel="noopener noreferrer"
						>
							Open listing <ExternalIcon size={20} />
						</a>
					)}
				</div>
			</Dialog>
		</div>
	);
}
