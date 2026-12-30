const COLOURS = ["#ffd166", "#ffffff", "#9ee6c8", "#ffb3c1", "#a5d8ff"];

/**
 * Paper pieces that fall once and stay. Positions come from the index, so no randomness.
 * Below the top band they keep to the sides, away from the words.
 */
export function Confetti() {
	return (
		<div class="confetti" aria-hidden="true">
			{Array.from({ length: 44 }, (_, i) => {
				const across = (i * 0.618034) % 1;
				const down = (i * 0.754878) % 1;
				const side = i % 2 ? 2 + across * 15 : 81 + across * 15;
				return (
					<span
						key={i}
						class={i % 9 === 4 ? "spark" : ""}
						style={{
							left: `${down < 0.12 ? across * 96 + 2 : side}%`,
							top: `${down * 92 + 2}%`,
							background: COLOURS[i % COLOURS.length]!,
							rotate: `${(i * 47) % 180}deg`,
							animationDelay: `${(i % 11) * 60}ms`,
						}}
					/>
				);
			})}
		</div>
	);
}
