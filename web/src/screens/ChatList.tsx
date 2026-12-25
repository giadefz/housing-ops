import { titleOf } from "../model/format";
import type { Match } from "../model/types";
import { Picture } from "../ui/Picture";
import { Empty } from "./Empty";

export function ChatList({
	conversations,
	onOpen,
	onExplore,
}: {
	/** Latest activity first. */
	conversations: Match[];
	onOpen: (id: string) => void;
	onExplore: () => void;
}) {
	const rows = (list: Match[]) => (
		<ul class="rows">
			{list.map(({ id, home, last, unread }) => (
				<li key={id}>
					<button
						type="button"
						data-thread={id}
						onClick={() => onOpen(id)}
					>
						<span class="thumb">
							<Picture photo={home.photos[0]!} alt="" />
						</span>
						<span class="text">
							<strong>{titleOf(home)}</strong>
							<span class="last">
								{last ? (
									<>
										{last.from === "me" && "You: "}
										<bdi>{last.text}</bdi>
									</>
								) : (
									"No messages yet"
								)}
							</span>
						</span>
						{unread > 0 && (
							<span class="unread">
								{unread}
								<span class="sr-only">
									{" "}
									unread message{unread > 1 && "s"}
								</span>
							</span>
						)}
					</button>
				</li>
			))}
		</ul>
	);
	const open = conversations.filter((c) => c.inCommon);
	const closed = conversations.filter((c) => !c.inCommon);
	return (
		<main class="page">
			<h2 tabIndex={-1}>Chat</h2>
			{conversations.length === 0 && (
				<Empty
					title="No chats yet"
					text="A chat opens when you both like the same home."
					onExplore={onExplore}
				/>
			)}
			{open.length > 0 && rows(open)}
			{closed.length > 0 && (
				<div class="closed">
					<h3>No longer in common</h3>
					{rows(closed)}
				</div>
			)}
		</main>
	);
}
