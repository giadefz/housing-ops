/** A person's initial on a disc. */
export function Avatar({ name, size }: { name: string; size: number }) {
	return (
		<svg
			class="avatar"
			width={size}
			height={size}
			viewBox="0 0 80 80"
			role="img"
			aria-label={name}
		>
			<rect width="80" height="80" fill="#1e293b" />
			<text
				x="40"
				y="52"
				text-anchor="middle"
				font-size="36"
				font-weight="700"
				fill="#fff"
			>
				{[...name][0]?.toUpperCase()}
			</text>
		</svg>
	);
}
