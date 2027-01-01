export function Logo({ size = 32 }: { size?: number }) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 40 40"
			aria-hidden="true"
			focusable="false"
		>
			<path
				d="M8 19v17h24V19L20 9z"
				fill="var(--surface)"
				stroke="var(--navy)"
				stroke-width="3"
				stroke-linejoin="round"
			/>
			<path
				d="M3 21L20 7l17 14"
				fill="none"
				stroke="var(--navy)"
				stroke-width="3"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
			<path
				d="M20 32s-7-4.1-7-8.600a3.600 3.600 0 0 1 7-1.500 3.600 3.600 0 0 1 7 1.500c0 4.500-7 8.600-7 8.600z"
				fill="#ff5a5f"
			/>
			<path
				d="M32 10.500s-4.500-2.600-4.500-5.400a2.300 2.300 0 0 1 4.500-1 2.300 2.300 0 0 1 4.500 1c0 2.800-4.500 5.400-4.500 5.400z"
				fill="#ff5a5f"
			/>
		</svg>
	);
}
