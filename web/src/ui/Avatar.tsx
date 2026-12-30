/** Drawn faces: the demo shows no real person. Unknown names get their initial. */
export function Avatar({
	name,
	size = 28,
	mine = false,
}: {
	name: string;
	size?: number;
	/** My own picture: the drawing belongs to "Luca" only. */
	mine?: boolean;
}) {
	const drawn = mine ? "Luca" : "Sofia";
	const face = name === drawn ? drawn : undefined;
	return (
		<svg
			class="avatar"
			width={size}
			height={size}
			viewBox="0 0 80 80"
			role="img"
			aria-label={name}
		>
			{face === "Sofia" && <Sofia />}
			{face === "Luca" && <Luca />}
			{!face && (
				<>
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
				</>
			)}
		</svg>
	);
}

const Smile = () => (
	<>
		<circle cx="32" cy="39" r="2.6" fill="#33241f" />
		<circle cx="48" cy="39" r="2.6" fill="#33241f" />
		<path
			d="M32 49q8 8 16 0z"
			fill="#fff"
			stroke="#8c3b35"
			stroke-width="1.8"
			stroke-linejoin="round"
		/>
		<circle cx="27" cy="46" r="3.500" fill="#f08a7c" opacity=".45" />
		<circle cx="53" cy="46" r="3.500" fill="#f08a7c" opacity=".45" />
	</>
);

const Sofia = () => (
	<>
		<rect width="80" height="80" fill="#ffd9a8" />
		<path d="M17 68C8 30 20 10 40 10s32 20 23 58z" fill="#8a3f24" />
		<path d="M14 80q4-20 26-20t26 20z" fill="#e8706a" />
		<path d="M34 52h12v11q-6 6-12 0z" fill="#e8ae88" />
		<ellipse cx="40" cy="39" rx="18" ry="20" fill="#f6c6a2" />
		<path
			d="M21 37q0-22 21-22 17 1 18 19-13-1-22-13-5 12-17 16z"
			fill="#8a3f24"
		/>
		<Smile />
	</>
);

const Luca = () => (
	<>
		<rect width="80" height="80" fill="#bfe3f2" />
		<path d="M12 80q4-20 28-20t28 20z" fill="#4c5b8c" />
		<path d="M33 52h14v11q-7 6-14 0z" fill="#d99b72" />
		<ellipse cx="40" cy="38" rx="18" ry="21" fill="#eab38a" />
		<path
			d="M22 40q1 21 18 21t18-21q-4 11-10 9-8-3-16 0-6 2-10-9z"
			fill="#4a3125"
		/>
		<path
			d="M21 38q-4-25 19-25 8-4 12 2 12 4 7 23-2-11-6-13-12 4-27 1-4 4-5 12z"
			fill="#4a3125"
		/>
		<Smile />
	</>
);
