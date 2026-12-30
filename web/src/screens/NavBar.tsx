import { ChatIcon, HeartIcon, HomeIcon, UserIcon } from "../ui/Icons";

export type Tab = "explore" | "matches" | "chat" | "profile";

export function NavBar({
	tab,
	matches,
	fresh,
	unread,
	onTab,
}: {
	tab: Tab;
	matches: number;
	/** At least one match has never been opened. */
	fresh: boolean;
	unread: number;
	onTab: (tab: Tab) => void;
}) {
	const items = [
		{ id: "explore", label: "Explore", icon: <HomeIcon /> },
		{
			id: "matches",
			label: `Matches (${matches})`,
			icon: <HeartIcon outline />,
			dot: fresh,
			said: fresh && "new matches",
		},
		{
			id: "chat",
			label: unread ? `Chat (${unread})` : "Chat",
			icon: <ChatIcon />,
			said:
				unread > 0 &&
				`${unread} unread message${unread > 1 ? "s" : ""}`,
		},
		{ id: "profile", label: "Profile", icon: <UserIcon /> },
	] as const;
	return (
		<nav aria-label="Sections">
			{items.map((item) => (
				<button
					key={item.id}
					type="button"
					aria-current={tab === item.id ? "page" : undefined}
					// What the badge says, spoken after the name of the section.
					aria-label={
						"said" in item && item.said
							? `${item.label}, ${item.said}`
							: undefined
					}
					onClick={() => onTab(item.id)}
				>
					{item.icon}
					<span>{item.label}</span>
					{"dot" in item && item.dot && (
						<span class="dot" aria-hidden="true" />
					)}
				</button>
			))}
		</nav>
	);
}
