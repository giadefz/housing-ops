import { HomeIcon, UserIcon } from "../ui/Icons";

export type Tab = "explore" | "profile";

export function NavBar({
	tab,
	onTab,
}: {
	tab: Tab;
	onTab: (tab: Tab) => void;
}) {
	const items = [
		{ id: "explore", label: "Explore", icon: <HomeIcon /> },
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
