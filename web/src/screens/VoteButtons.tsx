import type { ComponentChildren } from "preact";
import type { Choice } from "../model/types";
import type { Votes } from "../state/useVotes";
import { CrossIcon, HeartIcon, RewindIcon, StarIcon } from "../ui/Icons";

interface Vote {
	action: Choice;
	look: string;
	shortcut: string;
	icon: ComponentChildren;
	label: string;
}

const VOTES: Vote[] = [
	{
		action: "pass",
		look: "pass",
		shortcut: "ArrowLeft",
		icon: <CrossIcon size={28} />,
		label: "Pass",
	},
	{
		action: "favourite",
		look: "star",
		shortcut: "ArrowUp",
		icon: <StarIcon size={30} />,
		label: "Favourite",
	},
	{
		action: "like",
		look: "heart",
		shortcut: "ArrowRight",
		icon: <HeartIcon size={32} />,
		label: "Like",
	},
];

export function VoteButtons({
	votes,
	empty,
	blocked,
}: {
	votes: Votes;
	/** There is no home to vote on. */
	empty: boolean;
	/** True while a sheet is on top. */
	blocked: boolean;
}) {
	return (
		<div class="actions" role="group" aria-label="Vote">
			<button
				type="button"
				class="round small rewind"
				aria-label="Undo the last vote"
				aria-keyshortcuts="Z"
				disabled={!votes.canUndo || blocked}
				onClick={(e) => votes.pressUndo(e.timeStamp)}
			>
				<RewindIcon size={24} />
			</button>
			{VOTES.map(({ action, look, shortcut, icon, label }) => (
				<button
					key={action}
					type="button"
					class={`round ${look}`}
					aria-keyshortcuts={shortcut}
					disabled={empty || blocked}
					onClick={(e) => votes.pressVote(action, e.timeStamp)}
				>
					<span class="disc">{icon}</span>
					<span class="label">{label}</span>
				</button>
			))}
		</div>
	);
}
