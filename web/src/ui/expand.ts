/** Scrolls a card from its photo down to everything about the home, as a finger would. */
export function expand(card: Element | null | undefined): void {
	const scroll = card?.querySelector(".scroll");
	scroll?.scrollTo({
		top: scroll.clientHeight * 0.75,
		behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
			? "auto"
			: "smooth",
	});
}
