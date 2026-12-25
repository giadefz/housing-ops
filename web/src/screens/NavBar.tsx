import { ChatIcon, HeartIcon, HomeIcon, UserIcon } from "../ui/Icons";

export type Tab = "explore" | "matches" | "chat" | "profile";

export function NavBar({
	tab,
	matches,
	onTab,
}: {
	tab: Tab;
	matches: number;
	onTab: (tab: Tab) => void;
}) {
	const items = [
		{ id: "explore", label: "Explore", icon: <HomeIcon /> },
		{
			id: "matches",
			label: `Matches (${matches})`,
			icon: <HeartIcon outline />,
		},
		{ id: "chat", label: `Chat (${matches})`, icon: <ChatIcon /> },
		{ id: "profile", label: "Profile", icon: <UserIcon /> },
	] as const;
	return (
		<nav aria-label="Sections">
			{items.map((item) => (
				<button
					key={item.id}
					type="button"
					aria-current={tab === item.id ? "page" : undefined}
					onClick={() => onTab(item.id)}
				>
					{item.icon}
					<span>{item.label}</span>
				</button>
			))}
		</nav>
	);
}
