import { useRef } from "preact/hooks";
import { placeLabel, priceLabel, titleOf } from "../model/format";
import type { Match, Me } from "../model/types";
import { Avatar } from "../ui/Avatar";
import { Confetti } from "../ui/Confetti";
import { Dialog } from "../ui/Dialog";
import { HeartIcon } from "../ui/Icons";
import { Picture } from "../ui/Picture";

/** A double tap on the heart must not also dismiss the news it brought. */
const ARMED_AFTER = 450;

export function MatchScreen({
	match,
	me,
	onChat,
	onClose,
}: {
	match: Match;
	me: Me;
	onChat: () => void;
	onClose: () => void;
}) {
	const shownAt = useRef(performance.now());
	const armed = (action: () => void) => (event: MouseEvent) => {
		if (event.timeStamp - shownAt.current > ARMED_AFTER) action();
	};
	const partner = me.partner?.name ?? "";
	const { home } = match;

	return (
		<Dialog
			label={`It's a match: you both liked ${titleOf(home)}`}
			className="match"
			onClose={onClose}
		>
			<div class="match-top">
				<Confetti />
				<h2>CASA MATCH! 🏠❤️🎉</h2>
				<p class="both">You both liked this home!</p>
				<div class="pair">
					<Avatar name={me.name} size={96} mine />
					<span class="link">
						<HeartIcon size={26} />
					</span>
					<Avatar name={partner} size={96} />
				</div>
				<p class="names">
					{me.name} & {partner}
				</p>
				{match.inTune !== null && (
					<p class="tune">In tune: {match.inTune}%</p>
				)}
			</div>
			<figure class="match-home">
				<Picture photo={home.photos[0]!} />
				<figcaption>
					<strong>{titleOf(home)}</strong>
					<span>
						{placeLabel(home)} — {priceLabel(home.price)}
					</span>
				</figcaption>
			</figure>
			<div class="match-actions">
				<button type="button" class="primary" onClick={armed(onChat)}>
					Open chat & home info 💬
				</button>
				<button
					type="button"
					class="secondary"
					onClick={armed(onClose)}
				>
					Keep browsing 🏠
				</button>
			</div>
		</Dialog>
	);
}
