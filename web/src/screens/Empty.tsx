import { Logo } from "../ui/Logo";

/** A list with nothing in it yet says why, and where to go. */
export function Empty({
	title,
	text,
	onExplore,
}: {
	title: string;
	text: string;
	onExplore: () => void;
}) {
	return (
		<div class="nothing">
			<Logo size={80} />
			<h3>{title}</h3>
			<p>{text}</p>
			<button type="button" class="primary" onClick={onExplore}>
				Explore homes
			</button>
		</div>
	);
}
