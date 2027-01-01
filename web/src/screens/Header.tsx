import type { Home } from "../model/types";
import { Logo } from "../ui/Logo";

/** The name of the app and, over the home to vote, one tick for each of its photos. */
export function Header({ home, at = 0 }: { home?: Home; at?: number }) {
	return (
		<header>
			<Logo size={34} />
			<h1>CasaMatch</h1>
			{home && home.photos.length > 1 && (
				<div class="ticks" aria-hidden="true">
					{home.photos.map((_, i) => (
						<span key={i} class={i === at ? "on" : ""} />
					))}
				</div>
			)}
		</header>
	);
}
