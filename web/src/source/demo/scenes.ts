// Drawn rooms for homes that have no photo. Every scene is a plain SVG string built from a palette,
// so one template gives many different homes. No external files, no randomness: same input, same picture.

export type SceneName =
	| "living"
	| "loft"
	| "kitchen"
	| "bedroom"
	| "bathroom"
	| "terrace"
	| "facade"
	| "garden";

type Palette = (typeof PALETTES)[number];

const W = 800;
const H = 1000;

/** Wall, wall in shade, floor, floor line, wood, textile, second textile, metal, plant, sky. */
export const PALETTES = [
	{
		id: "morning",
		wall: "#F6EDE3",
		shade: "#E9DACA",
		floor: "#D9B48C",
		line: "#C79E74",
		wood: "#A8734A",
		cloth: "#5E7C88",
		cloth2: "#F2A65A",
		metal: "#3A3F4B",
		leaf: "#5C8D62",
		leaf2: "#3F6B4A",
		sky: "#BFE3F2",
		sky2: "#FDF3DC",
		accent: "#FF5A5F",
	},
	{
		id: "coral",
		wall: "#FBE9E2",
		shade: "#F1D2C6",
		floor: "#C99B7A",
		line: "#B58463",
		wood: "#8A5A3C",
		cloth: "#E8706A",
		cloth2: "#FFD9A0",
		metal: "#2F3542",
		leaf: "#6B9B6E",
		leaf2: "#477350",
		sky: "#FFD8B5",
		sky2: "#FFF1DA",
		accent: "#1E293B",
	},
	{
		id: "sage",
		wall: "#E9EFE6",
		shade: "#D3DECF",
		floor: "#CDB08D",
		line: "#B99A75",
		wood: "#96693F",
		cloth: "#7C9A7E",
		cloth2: "#F4E3C3",
		metal: "#36413B",
		leaf: "#4E8457",
		leaf2: "#325F3C",
		sky: "#CFEAF0",
		sky2: "#F6FBEF",
		accent: "#E07A5F",
	},
	{
		id: "dusk",
		wall: "#D9DCEC",
		shade: "#BFC4DD",
		floor: "#9C8574",
		line: "#87705F",
		wood: "#6D4C3A",
		cloth: "#4C5B8C",
		cloth2: "#F1B5A6",
		metal: "#262B3F",
		leaf: "#5A8A78",
		leaf2: "#3B6557",
		sky: "#F5A98B",
		sky2: "#6F7FB8",
		accent: "#FFC45C",
	},
	{
		id: "linen",
		wall: "#F4F1EC",
		shade: "#E3DDD3",
		floor: "#E2C7A3",
		line: "#D0B189",
		wood: "#B98A5A",
		cloth: "#C9B8A3",
		cloth2: "#8FA9B5",
		metal: "#4A4A4A",
		leaf: "#79A06F",
		leaf2: "#557B4D",
		sky: "#D6EDF7",
		sky2: "#FFFFFF",
		accent: "#D9695F",
	},
	{
		id: "teal",
		wall: "#2F5D62",
		shade: "#264C50",
		floor: "#C79A6B",
		line: "#B38655",
		wood: "#8B5E3C",
		cloth: "#D98E4A",
		cloth2: "#F3E9DC",
		metal: "#1E2A2C",
		leaf: "#7FB08A",
		leaf2: "#4F8560",
		sky: "#CDE9EE",
		sky2: "#FFF6E3",
		accent: "#F2C14E",
	},
];

const rect = (
	x: number,
	y: number,
	w: number,
	h: number,
	fill: string,
	r = 0,
	extra = "",
) =>
	`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${extra}/>`;
const path = (d: string, fill: string, extra = "") =>
	`<path d="${d}" fill="${fill}" ${extra}/>`;
const circle = (x: number, y: number, r: number, fill: string, extra = "") =>
	`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
const line = (
	x1: number,
	y1: number,
	x2: number,
	y2: number,
	stroke: string,
	w = 4,
	extra = "",
) =>
	`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
const group = (transform: string, body: string) =>
	`<g transform="${transform}">${body}</g>`;

/** The definitions every scene shares: light from the window, soft shadow, sky. Ids carry the scene key so two pictures can live in one page. */
const defs = (key: string, p: Palette) => `<defs>
<linearGradient id="sky-${key}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky}"/><stop offset="1" stop-color="${p.sky2}"/></linearGradient>
<linearGradient id="wall-${key}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.wall}"/><stop offset="1" stop-color="${p.shade}"/></linearGradient>
<linearGradient id="floor-${key}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.line}"/><stop offset="1" stop-color="${p.floor}"/></linearGradient>
<linearGradient id="beam-${key}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="soft-${key}"><stop offset="0" stop-color="#000" stop-opacity=".28"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<radialGradient id="glow-${key}"><stop offset="0" stop-color="#FFE9B8" stop-opacity=".9"/><stop offset="1" stop-color="#FFE9B8" stop-opacity="0"/></radialGradient>
</defs>`;

const shadow = (key: string, x: number, y: number, rx: number, ry = 18) =>
	`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="url(#soft-${key})"/>`;

/** Wall, skirting, and a plank floor in perspective. */
function room(key: string, p: Palette, horizon = 700) {
	const planks = [-500, -260, -60, 110, 260, 400, 540, 690, 860, 1060, 1300]
		.map((x) =>
			line(
				400 + (x - 400) * 0.42,
				horizon,
				x,
				H,
				p.line,
				2.5,
				'opacity=".55"',
			),
		)
		.join("");
	const seams = [horizon + 46, horizon + 110, horizon + 196]
		.map((y) => line(0, y, W, y, p.line, 1.5, 'opacity=".28"'))
		.join("");
	return (
		rect(0, 0, W, horizon, `url(#wall-${key})`) +
		rect(0, horizon, W, H - horizon, `url(#floor-${key})`) +
		planks +
		seams +
		rect(0, horizon - 16, W, 16, "#fff", 0, 'opacity=".55"')
	);
}

/** A window with a view: hills or roofs, and curtains. */
function windowView(
	key: string,
	p: Palette,
	x: number,
	y: number,
	w: number,
	h: number,
	view: "roofs" | "hills" = "roofs",
	curtains = true,
) {
	const id = `win-${key}-${x}`;
	const roofs = [0, 0.18, 0.4, 0.58, 0.8]
		.map((f, i) => {
			const rw = w * 0.3;
			const rh = h * (0.2 + ((i * 7) % 5) * 0.035);
			const rx = x + f * w - 10;
			const top = y + h - rh;
			return (
				rect(rx, top, rw, rh, i % 2 ? "#E9C3A2" : "#F1D6B8") +
				path(
					`M${rx - 8} ${top} L${rx + rw / 2} ${top - 26} L${rx + rw + 8} ${top} Z`,
					i % 2 ? "#C9704F" : "#B85F45",
				) +
				rect(rx + rw * 0.3, top + 18, 12, 18, "#8FA6B2", 2) +
				rect(rx + rw * 0.6, top + 18, 12, 18, "#8FA6B2", 2)
			);
		})
		.join("");
	const hills =
		path(
			`M${x} ${y + h} V${y + h * 0.66} Q${x + w * 0.25} ${y + h * 0.5} ${x + w * 0.5} ${y + h * 0.64} T${x + w} ${y + h * 0.6} V${y + h} Z`,
			"#8FB98B",
		) +
		path(
			`M${x} ${y + h} V${y + h * 0.82} Q${x + w * 0.35} ${y + h * 0.7} ${x + w * 0.6} ${y + h * 0.82} T${x + w} ${y + h * 0.78} V${y + h} Z`,
			"#6FA071",
		);
	const drape = (cx: number, dir: number) =>
		path(
			`M${cx} ${y - 24} h${dir * 74} q${dir * -10} ${h * 0.5} ${dir * 6} ${h + 90} h${dir * -80} Z`,
			"#fff",
			'opacity=".82"',
		) +
		[18, 38, 56]
			.map((d) =>
				line(
					cx + dir * d,
					y - 20,
					cx + dir * (d - 2),
					y + h + 58,
					p.shade,
					2,
					'opacity=".7"',
				),
			)
			.join("");
	return (
		`<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/></clipPath>` +
		rect(x - 14, y - 14, w + 28, h + 28, "#fff", 10) +
		`<g clip-path="url(#${id})">` +
		rect(x, y, w, h, `url(#sky-${key})`) +
		circle(x + w * 0.74, y + h * 0.26, 30, "#fff", 'opacity=".75"') +
		(view === "roofs" ? roofs : hills) +
		"</g>" +
		rect(x + w / 2 - 5, y, 10, h, "#fff") +
		rect(x, y + h * 0.42, w, 8, "#fff") +
		rect(x - 24, y + h + 12, w + 48, 14, "#fff", 4) +
		(curtains
			? rect(x - 60, y - 34, w + 120, 9, p.metal, 5) +
				drape(x - 46, 1) +
				drape(x + w + 46, -1)
			: "")
	);
}

/** Light that falls from a window onto the floor. */
const beam = (key: string, x: number, y: number, w: number) =>
	path(
		`M${x} ${y} h${w} l${w * 0.7} ${H - y} h${-w * 1.25} Z`,
		`url(#beam-${key})`,
		'opacity=".5"',
	);

function plant(
	key: string,
	p: Palette,
	x: number,
	y: number,
	s = 1,
	pot: string = p.accent,
) {
	const leaves = (
		[
			[-62, -150, -34],
			[-34, -196, -14],
			[4, -214, 4],
			[42, -186, 20],
			[70, -140, 40],
			[-80, -96, -52],
			[88, -88, 56],
		] as const
	)
		.map(
			([lx, ly, a], i) =>
				`<path d="M0 0 C${lx * 0.3} ${ly * 0.4} ${lx * 0.7 - 24} ${ly * 0.75} ${lx} ${ly} C${lx * 0.8 + 26} ${ly * 0.7} ${lx * 0.4 + 14} ${ly * 0.35} 0 0 Z" fill="${i % 2 ? p.leaf : p.leaf2}" transform="rotate(${a * 0.25})"/>`,
		)
		.join("");
	return (
		shadow(key, x, y + 4, 60 * s) +
		group(`translate(${x} ${y - 70 * s}) scale(${s})`, leaves) +
		group(
			`translate(${x} ${y}) scale(${s})`,
			path("M-40 -76 H40 L30 0 H-30 Z", pot) +
				rect(-44, -86, 88, 16, pot, 5) +
				path("M12 -70 H36 L28 0 H8 Z", "#000", 'opacity=".12"'),
		)
	);
}

function lamp(key: string, p: Palette, x: number, y: number, h = 330) {
	return (
		circle(x, y - h, 130, `url(#glow-${key})`) +
		shadow(key, x, y + 2, 46, 10) +
		rect(x - 3, y - h, 6, h, p.metal, 3) +
		rect(x - 34, y - 8, 68, 10, p.metal, 5) +
		path(
			`M${x - 46} ${y - h + 30} L${x - 28} ${y - h - 52} H${x + 28} L${x + 46} ${y - h + 30} Z`,
			"#FFF4D8",
		) +
		path(
			`M${x + 8} ${y - h - 52} H${x + 28} L${x + 46} ${y - h + 30} H${x + 16} Z`,
			"#E9CF9A",
			'opacity=".6"',
		)
	);
}

const frame = (
	p: Palette,
	x: number,
	y: number,
	w: number,
	h: number,
	art: string,
) =>
	rect(x + 6, y + 8, w, h, "#000", 4, 'opacity=".12"') +
	rect(x, y, w, h, p.metal, 4) +
	rect(x + 7, y + 7, w - 14, h - 14, "#fff", 2) +
	art;

function sofa(key: string, p: Palette, x: number, y: number, w = 430) {
	const seat = w / 2 - 30;
	return (
		shadow(key, x + w / 2, y + 4, w * 0.56, 24) +
		rect(x + 26, y - 22, 14, 26, p.wood, 3) +
		rect(x + w - 40, y - 22, 14, 26, p.wood, 3) +
		rect(x + 20, y - 196, w - 40, 150, p.cloth, 30) +
		rect(x + 20, y - 100, w - 40, 78, p.cloth, 16) +
		rect(x + 32, y - 112, seat, 52, "#fff", 16, 'opacity=".14"') +
		rect(x + 38 + seat, y - 112, seat, 52, "#fff", 16, 'opacity=".14"') +
		rect(x, y - 138, 46, 118, p.cloth, 20) +
		rect(x + w - 46, y - 138, 46, 118, p.cloth, 20) +
		rect(x, y - 138, 46, 118, "#000", 20, 'opacity=".08"') +
		rect(x + w - 46, y - 138, 46, 118, "#000", 20, 'opacity=".08"') +
		group(
			`translate(${x + 84} ${y - 128}) rotate(-10)`,
			rect(-34, -34, 72, 68, p.cloth2, 12) +
				line(-22, 0, 26, 0, "#fff", 3, 'opacity=".5"'),
		) +
		group(
			`translate(${x + w - 88} ${y - 128}) rotate(9)`,
			rect(-34, -34, 70, 68, p.accent, 12),
		)
	);
}

const rug = (p: Palette, x: number, y: number, w: number, h = 44) =>
	`<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="${p.cloth2}" opacity=".85"/><ellipse cx="${x}" cy="${y}" rx="${w - 26}" ry="${h - 11}" fill="none" stroke="#fff" stroke-width="4" opacity=".6"/>`;

const scenes: Record<SceneName, (key: string, p: Palette) => string> = {
	living(key, p) {
		return (
			room(key, p) +
			windowView(key, p, 96, 150, 250, 330, "roofs") +
			beam(key, 110, 700, 220) +
			frame(
				p,
				500,
				210,
				116,
				150,
				circle(558, 262, 28, p.accent) +
					path("M514 348 L558 290 L604 348 Z", p.leaf),
			) +
			frame(
				p,
				638,
				250,
				92,
				110,
				rect(652, 264, 64, 38, p.cloth, 2) +
					rect(652, 308, 64, 38, p.cloth2, 2),
			) +
			rug(p, 430, 900, 330) +
			lamp(key, p, 706, 770) +
			sofa(key, p, 210, 800) +
			shadow(key, 400, 924, 130, 16) +
			rect(300, 866, 200, 16, p.wood, 8) +
			rect(318, 880, 10, 46, p.wood, 3) +
			rect(472, 880, 10, 46, p.wood, 3) +
			rect(340, 848, 62, 18, p.cloth2, 3) +
			rect(346, 836, 50, 13, p.accent, 3) +
			path("M436 866 q-4 -34 14 -34 t14 34 Z", "#fff") +
			plant(key, p, 96, 838, 0.95)
		);
	},
	loft(key, p) {
		const bricks = Array.from({ length: 11 }, (_, r) =>
			Array.from({ length: 9 }, (_, c) =>
				rect(
					c * 96 + (r % 2 ? -48 : 0),
					40 + r * 60,
					90,
					54,
					"#C98A6B",
					4,
					`opacity="${0.5 + ((r * 3 + c * 5) % 4) * 0.12}"`,
				),
			).join(""),
		).join("");
		return (
			rect(0, 0, W, 720, "#B87457") +
			bricks +
			rect(0, 720, W, 280, `url(#floor-${key})`) +
			[60, 190, 330, 480, 640, 800]
				.map((x) =>
					line(
						400 + (x - 400) * 0.6,
						720,
						x + (x - 400) * 0.7,
						H,
						p.line,
						2.5,
						'opacity=".5"',
					),
				)
				.join("") +
			rect(0, 0, W, 34, p.metal) +
			windowView(key, p, 410, 130, 300, 420, "roofs", false) +
			[485, 560, 635].map((x) => rect(x, 130, 5, 420, p.metal)).join("") +
			[235, 340, 445].map((y) => rect(410, y, 300, 5, p.metal)).join("") +
			beam(key, 420, 720, 270) +
			(
				[
					[170, 190],
					[270, 240],
				] as const
			)
				.map(
					([x, h]) =>
						line(x, 34, x, h, p.metal, 4) +
						circle(x, h + 26, 90, `url(#glow-${key})`) +
						path(
							`M${x - 38} ${h + 34} Q${x} ${h - 34} ${x + 38} ${h + 34} Z`,
							p.metal,
						),
				)
				.join("") +
			rug(p, 330, 906, 300) +
			sofa(key, p, 60, 830, 420) +
			shadow(key, 600, 880, 90, 14) +
			path(
				"M548 874 L566 760 H640 L656 874 H640 L630 790 H576 L564 874 Z",
				p.wood,
			) +
			rect(552, 744, 100, 24, p.accent, 10) +
			rect(560, 640, 84, 110, p.accent, 18) +
			plant(key, p, 730, 850, 1.1, p.metal)
		);
	},
	kitchen(key, p) {
		const tiles = Array.from({ length: 4 }, (_, r) =>
			Array.from({ length: 14 }, (_, c) =>
				rect(
					20 + c * 56 + (r % 2 ? -28 : 0),
					402 + r * 40,
					52,
					36,
					"#fff",
					4,
					`opacity="${0.55 + ((r + c * 3) % 3) * 0.15}"`,
				),
			).join(""),
		).join("");
		const door = (x: number, w: number) =>
			rect(x, 578, w, 210, p.cloth, 6) +
			rect(x + 12, 592, w - 24, 182, "#fff", 4, 'opacity=".1"') +
			rect(x + w / 2 - 24, 606, 48, 7, p.cloth2, 3);
		return (
			room(key, p, 790) +
			tiles +
			windowView(key, p, 300, 130, 210, 230, "hills", false) +
			beam(key, 300, 790, 200) +
			(
				[
					[36, 220],
					[540, 224],
				] as const
			)
				.map(
					([x, w]) =>
						rect(x, 150, w, 210, p.cloth, 6) +
						rect(
							x + w / 2 - 2,
							158,
							4,
							194,
							"#000",
							0,
							'opacity=".15"',
						) +
						rect(x + w / 2 - 34, 326, 22, 6, p.cloth2, 3) +
						rect(x + w / 2 + 12, 326, 22, 6, p.cloth2, 3),
				)
				.join("") +
			rect(10, 556, 780, 24, p.wood, 4) +
			rect(10, 576, 780, 6, "#000", 0, 'opacity=".12"') +
			door(20, 176) +
			door(206, 176) +
			rect(392, 578, 196, 210, p.metal, 6) +
			rect(408, 632, 164, 120, "#10141C", 8) +
			rect(418, 642, 144, 100, "#F2A65A", 6, 'opacity=".22"') +
			[420, 456, 492, 528]
				.map((x) => circle(x + 16, 606, 9, "#fff", 'opacity=".75"'))
				.join("") +
			door(598, 182) +
			path(
				"M330 556 v-52 q0 -30 32 -30 h14 v14 h-12 q-14 0 -14 18 v50 Z",
				p.metal,
			) +
			rect(430, 540, 120, 8, "#10141C", 3) +
			rect(456, 500, 66, 40, p.accent, 8) +
			rect(446, 494, 86, 9, p.metal, 4) +
			rect(96, 470, 20, 86, p.leaf2, 6) +
			rect(122, 486, 20, 70, p.cloth2, 6) +
			rect(148, 478, 20, 78, p.accent, 6) +
			path("M640 556 q-46 -4 -46 -34 h112 q0 30 -46 34 Z", "#fff") +
			circle(626, 512, 17, "#F2A03D") +
			circle(654, 506, 18, "#E2574C") +
			circle(680, 514, 15, "#9BBF56") +
			shadow(key, 250, 936, 60, 12) +
			shadow(key, 470, 936, 60, 12) +
			[250, 470]
				.map(
					(x) =>
						rect(x - 48, 816, 96, 18, p.wood, 9) +
						line(x - 34, 834, x - 46, 936, p.metal, 7) +
						line(x + 34, 834, x + 46, 936, p.metal, 7) +
						line(x - 40, 890, x + 40, 890, p.metal, 5),
				)
				.join("")
		);
	},
	bedroom(key, p) {
		return (
			room(key, p) +
			windowView(key, p, 520, 150, 190, 310, "hills") +
			beam(key, 500, 700, 200) +
			frame(
				p,
				150,
				170,
				210,
				140,
				path("M160 300 Q220 220 280 262 T350 230 V300 Z", p.leaf) +
					circle(312, 208, 16, p.accent),
			) +
			rect(70, 420, 400, 320, p.wood, 26) +
			rect(88, 438, 364, 300, "#fff", 18, 'opacity=".12"') +
			shadow(key, 280, 930, 300, 28) +
			rect(52, 620, 440, 250, "#fff", 26) +
			rect(52, 700, 440, 190, p.cloth, 24) +
			path(
				"M52 730 q110 34 220 0 t220 0 v-14 q0 -16 -20 -16 h-400 q-20 0 -20 16 Z",
				"#fff",
				'opacity=".9"',
			) +
			[120, 200, 280, 360, 430]
				.map((x) =>
					line(x, 764, x - 8, 880, "#000", 3, 'opacity=".08"'),
				)
				.join("") +
			rect(92, 580, 160, 86, "#fff", 26) +
			rect(290, 580, 160, 86, "#fff", 26) +
			rect(92, 640, 160, 26, p.shade, 13, 'opacity=".7"') +
			rect(290, 640, 160, 26, p.shade, 13, 'opacity=".7"') +
			rect(196, 612, 150, 66, p.cloth2, 22) +
			path(
				"M372 710 h124 v176 q-62 20 -124 0 Z",
				p.accent,
				'opacity=".9"',
			) +
			rect(62, 886, 20, 40, p.wood, 4) +
			rect(462, 886, 20, 40, p.wood, 4) +
			shadow(key, 604, 846, 74, 14) +
			rect(540, 700, 128, 140, p.wood, 8) +
			rect(552, 716, 104, 50, "#fff", 4, 'opacity=".16"') +
			rect(552, 776, 104, 50, "#fff", 4, 'opacity=".16"') +
			circle(604, 741, 5, p.cloth2) +
			circle(604, 801, 5, p.cloth2) +
			circle(604, 610, 110, `url(#glow-${key})`) +
			rect(600, 640, 8, 60, p.metal) +
			path("M566 648 L584 584 H624 L642 648 Z", "#FFF4D8") +
			plant(key, p, 730, 880, 0.9)
		);
	},
	bathroom(key, p) {
		const tiles = Array.from({ length: 9 }, (_, r) =>
			Array.from({ length: 10 }, (_, c) =>
				rect(
					c * 82,
					r * 82,
					78,
					78,
					"#fff",
					5,
					`opacity="${0.35 + ((r * 5 + c * 3) % 4) * 0.12}"`,
				),
			).join(""),
		).join("");
		const checks = Array.from({ length: 4 }, (_, r) =>
			Array.from({ length: 8 }, (_, c) =>
				path(
					`M${400 + (c - 4) * (110 + r * 22)} ${738 + r * 66} h${110 + r * 22} l${(c - 3) * 22} 66 h${-(132 + r * 22)} Z`,
					(r + c) % 2 ? p.shade : "#fff",
					'opacity=".9"',
				),
			).join(""),
		).join("");
		return (
			rect(0, 0, W, 738, p.wall) +
			tiles +
			rect(0, 738, W, 262, p.shade) +
			checks +
			windowView(key, p, 90, 130, 190, 240, "hills", false) +
			beam(key, 90, 738, 180) +
			circle(566, 280, 126, p.wood) +
			circle(566, 280, 112, "#DCEBF0") +
			path(
				"M486 330 L620 196 L650 222 L516 358 Z",
				"#fff",
				'opacity=".5"',
			) +
			shadow(key, 566, 846, 190, 18) +
			rect(396, 500, 340, 26, "#fff", 8) +
			rect(410, 526, 312, 300, p.wood, 10) +
			rect(424, 542, 138, 268, "#fff", 6, 'opacity=".12"') +
			rect(570, 542, 138, 268, "#fff", 6, 'opacity=".12"') +
			rect(540, 660, 8, 50, p.cloth2, 4) +
			rect(584, 660, 8, 50, p.cloth2, 4) +
			path("M486 500 q4 -52 80 -52 t80 52 Z", "#fff") +
			path(
				"M558 450 v-46 q0 -22 26 -22 h6 v12 q-16 0 -16 16 v40 Z",
				p.metal,
			) +
			rect(430, 452, 20, 48, p.accent, 6) +
			rect(456, 466, 16, 34, p.leaf, 5) +
			shadow(key, 200, 912, 210, 22) +
			rect(20, 660, 380, 34, "#fff", 17) +
			path(
				"M34 690 H386 Q384 880 300 884 H120 Q40 880 34 690 Z",
				"#fff",
			) +
			path(
				"M34 690 H386 q-1 26 -4 50 H38 q-3 -24 -4 -50 Z",
				p.shade,
				'opacity=".55"',
			) +
			rect(96, 880, 18, 28, p.metal, 5) +
			rect(300, 880, 18, 28, p.metal, 5) +
			(
				[
					[90, 654, 22],
					[122, 642, 28],
					[160, 650, 24],
					[196, 640, 30],
					[236, 652, 22],
				] as const
			)
				.map(([x, y, r]) => circle(x, y, r, "#fff", 'opacity=".96"'))
				.join("") +
			plant(key, p, 734, 924, 0.85, p.cloth) +
			rect(300, 560, 70, 100, p.cloth, 6) +
			rect(292, 552, 86, 9, p.metal, 4) +
			rect(300, 636, 70, 8, "#fff", 0, 'opacity=".5"')
		);
	},
	terrace(key, p) {
		const roofs = Array.from({ length: 9 }, (_, i) => {
			const x = i * 104 - 40;
			const h = 90 + ((i * 37) % 70);
			return (
				rect(
					x,
					560 - h,
					112,
					h + 60,
					i % 3 === 0
						? "#E8B48C"
						: i % 3 === 1
							? "#F0CFA8"
							: "#E3A57F",
				) +
				path(
					`M${x - 10} ${560 - h} L${x + 56} ${524 - h} L${x + 122} ${560 - h} Z`,
					i % 2 ? "#B85F45" : "#C9704F",
				) +
				[0, 1, 2]
					.map((k) =>
						rect(x + 18 + k * 30, 590 - h, 14, 22, "#7D8FA0", 3),
					)
					.join("")
			);
		}).join("");
		const deck = Array.from({ length: 10 }, (_, i) =>
			rect(
				0,
				720 + i * 28,
				W,
				25,
				i % 2 ? p.wood : p.line,
				0,
				'opacity=".92"',
			),
		).join("");
		return (
			rect(0, 0, W, 620, `url(#sky-${key})`) +
			circle(610, 190, 150, `url(#glow-${key})`) +
			circle(610, 190, 54, "#FFF3CF") +
			(
				[
					[120, 130, 1],
					[330, 210, 0.8],
					[700, 90, 0.7],
				] as const
			)
				.map(([x, y, s]) =>
					group(
						`translate(${x} ${y}) scale(${s})`,
						`<g fill="#fff" opacity=".85">${circle(0, 0, 26, "#fff")}${circle(32, -12, 34, "#fff")}${circle(70, 0, 26, "#fff")}${rect(-10, 0, 90, 26, "#fff", 13)}</g>`,
					),
				)
				.join("") +
			rect(318, 396, 116, 120, "#E9C3A2") +
			path("M318 400 q0 -86 58 -92 q58 6 58 92 Z", "#C98A6B") +
			rect(364, 286, 24, 26, "#E9C3A2", 4) +
			rect(373, 254, 6, 34, p.metal, 3) +
			roofs +
			rect(0, 606, W, 114, p.shade) +
			deck +
			Array.from({ length: 17 }, (_, i) =>
				rect(i * 50 + 4, 566, 7, 160, p.metal),
			).join("") +
			rect(0, 556, W, 14, p.metal, 5) +
			rect(0, 716, W, 10, p.metal) +
			path(
				"M0 40 Q200 128 400 58 T800 50",
				"none",
				`stroke="${p.metal}" stroke-width="3"`,
			) +
			[60, 150, 240, 330, 420, 510, 600, 690, 770]
				.map(
					(x, i) =>
						circle(
							x,
							74 + [6, 22, 22, 6, -2, 2, 2, -4, -8][i]!,
							24,
							`url(#glow-${key})`,
						) +
						circle(
							x,
							74 + [6, 22, 22, 6, -2, 2, 2, -4, -8][i]!,
							8,
							"#FFE9A8",
						),
				)
				.join("") +
			shadow(key, 410, 934, 210, 22) +
			rect(300, 790, 220, 16, "#fff", 8) +
			rect(402, 806, 14, 122, p.metal) +
			rect(350, 922, 118, 10, p.metal, 5) +
			rect(366, 752, 20, 38, "#fff", 5) +
			rect(430, 762, 44, 28, p.accent, 6) +
			path(
				"M408 790 v-46 M408 750 q-22 -10 -20 -34 q20 4 20 34 q4 -30 22 -34 q0 26 -22 36",
				p.leaf,
				`stroke="${p.leaf2}" stroke-width="4"`,
			) +
			(
				[
					[170, 1],
					[650, -1],
				] as const
			)
				.map(
					([x, d]) =>
						shadow(key, x, 946, 92, 16) +
						rect(x - 62, 842, 124, 20, p.cloth, 10) +
						rect(
							x - 62 + (d > 0 ? 0 : 104),
							716,
							20,
							140,
							p.cloth,
							10,
						) +
						rect(x - 54, 826, 108, 20, p.cloth2, 10) +
						line(x - 50, 862, x - 58, 944, p.metal, 8) +
						line(x + 50, 862, x + 58, 944, p.metal, 8),
				)
				.join("") +
			plant(key, p, 60, 806, 1) +
			plant(key, p, 746, 800, 1.05, p.cloth2)
		);
	},
	facade(key, p) {
		const win = (x: number, y: number, open: boolean) =>
			rect(x - 8, y - 8, 106, 142, "#fff", 6) +
			rect(x, y, 90, 126, "#9DB9C7", 3) +
			path(
				`M${x} ${y + 70} L${x + 60} ${y} H${x + 90} L${x + 10} ${y + 126} H${x} Z`,
				"#fff",
				'opacity=".28"',
			) +
			rect(x + 42, y, 6, 126, "#fff") +
			rect(x, y + 52, 90, 6, "#fff") +
			rect(x - 46, y - 6, 36, 138, p.leaf2, 4) +
			rect(x + 100, y - 6, 36, 138, p.leaf2, 4) +
			[16, 36, 56, 76, 96, 116]
				.map(
					(d) =>
						rect(
							x - 42,
							y + d - 6,
							28,
							5,
							"#000",
							0,
							'opacity=".16"',
						) +
						rect(
							x + 104,
							y + d - 6,
							28,
							5,
							"#000",
							0,
							'opacity=".16"',
						),
				)
				.join("") +
			(open
				? rect(x - 18, y + 128, 126, 26, p.wood, 5) +
					[0, 22, 44, 66, 88]
						.map((d, i) =>
							circle(
								x + d,
								y + 124,
								15,
								i % 2 ? p.accent : p.leaf,
							),
						)
						.join("")
				: "");
		return (
			rect(0, 0, W, H, `url(#sky-${key})`) +
			(
				[
					[90, 120, 1],
					[600, 84, 0.9],
				] as const
			)
				.map(([x, y, s]) =>
					group(
						`translate(${x} ${y}) scale(${s})`,
						circle(0, 0, 26, "#fff", 'opacity=".85"') +
							circle(34, -14, 36, "#fff", 'opacity=".85"') +
							circle(74, 0, 26, "#fff", 'opacity=".85"') +
							rect(-10, 0, 96, 26, "#fff", 13, 'opacity=".85"'),
					),
				)
				.join("") +
			rect(0, 300, 120, 560, "#E9C9A6") +
			rect(690, 260, 110, 600, "#D9A987") +
			path("M-10 300 L60 262 L130 300 Z", "#B85F45") +
			path("M680 260 L745 226 L810 260 Z", "#A95540") +
			rect(110, 250, 590, 620, `url(#wall-${key})`) +
			rect(110, 250, 590, 620, p.cloth2, 0, 'opacity=".28"') +
			path("M84 254 L406 120 L728 254 Z", "#C2664A") +
			[0, 1, 2, 3, 4]
				.map((i) =>
					line(
						150 + i * 14,
						232 - i * 22,
						662 - i * 14,
						232 - i * 22,
						"#A9543C",
						4,
						'opacity=".55"',
					),
				)
				.join("") +
			rect(560, 128, 44, 80, "#D8B595", 3) +
			rect(552, 120, 60, 14, "#A9543C", 3) +
			win(190, 310, true) +
			win(360, 310, false) +
			win(530, 310, true) +
			rect(110, 500, 590, 12, "#fff", 0, 'opacity=".7"') +
			win(190, 560, false) +
			win(530, 560, true) +
			rect(344, 556, 122, 22, p.accent, 8) +
			path("M344 578 h122 l14 26 h-150 Z", p.accent, 'opacity=".75"') +
			rect(352, 604, 106, 262, "#fff", 6) +
			rect(362, 614, 86, 252, p.metal, 5) +
			rect(374, 630, 62, 90, "#9DB9C7", 4) +
			circle(438, 748, 6, p.accent) +
			circle(
				405,
				672,
				26,
				"none",
				`stroke="${p.leaf}" stroke-width="9"`,
			) +
			rect(0, 866, W, 134, "#C9BFB4") +
			rect(0, 866, W, 14, "#fff", 0, 'opacity=".45"') +
			[70, 210, 350, 490, 630, 770]
				.map((x) =>
					line(
						x,
						880,
						x + (x - 400) * 0.35,
						H,
						"#fff",
						3,
						'opacity=".35"',
					),
				)
				.join("") +
			rect(336, 862, 138, 16, "#EFE7DD", 4) +
			plant(key, p, 312, 876, 0.62, p.wood) +
			plant(key, p, 498, 876, 0.62, p.wood) +
			shadow(key, 620, 944, 90, 10) +
			circle(
				580,
				916,
				28,
				"none",
				`stroke="${p.metal}" stroke-width="6"`,
			) +
			circle(
				664,
				916,
				28,
				"none",
				`stroke="${p.metal}" stroke-width="6"`,
			) +
			path(
				"M580 916 L606 866 H648 L664 916 M606 866 L622 916 L648 866 M600 856 h16 M648 866 l-6 -18 h14",
				"none",
				`stroke="${p.accent}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"`,
			)
		);
	},
	garden(key, p) {
		const tree = (x: number, y: number, s: number) =>
			shadow(key, x, y + 2, 90 * s, 16) +
			rect(x - 11 * s, y - 150 * s, 22 * s, 152 * s, p.wood, 6) +
			circle(x, y - 236 * s, 104 * s, p.leaf2) +
			circle(x - 62 * s, y - 190 * s, 70 * s, p.leaf) +
			circle(x + 64 * s, y - 196 * s, 74 * s, p.leaf) +
			circle(x - 20 * s, y - 268 * s, 62 * s, "#fff", 'opacity=".12"');
		return (
			rect(0, 0, W, 640, `url(#sky-${key})`) +
			circle(150, 170, 140, `url(#glow-${key})`) +
			circle(150, 170, 48, "#FFF3CF") +
			path("M0 520 Q200 420 400 500 T800 470 V700 H0 Z", "#A9CBA0") +
			path("M0 580 Q260 510 520 580 T800 560 V760 H0 Z", "#8DB886") +
			rect(0, 690, W, 310, "#7FB071") +
			path("M0 690 Q400 640 800 690 V740 H0 Z", "#7FB071") +
			shadow(key, 440, 752, 290, 24) +
			rect(210, 430, 460, 320, `url(#wall-${key})`) +
			path("M176 436 L440 268 L704 436 Z", "#B85F45") +
			path("M440 268 L704 436 H640 Z", "#000", 'opacity=".12"') +
			rect(560, 290, 40, 84, "#D8B595", 3) +
			rect(552, 282, 56, 13, "#A9543C", 3) +
			rect(260, 500, 122, 116, "#fff", 6) +
			rect(270, 510, 102, 96, "#9DB9C7", 3) +
			rect(317, 510, 8, 96, "#fff") +
			rect(270, 552, 102, 7, "#fff") +
			rect(438, 492, 194, 258, "#fff", 6) +
			rect(450, 504, 170, 246, "#A9C6D3", 3) +
			rect(531, 504, 8, 246, "#fff") +
			path("M450 640 L560 504 H606 L450 700 Z", "#fff", 'opacity=".3"') +
			circle(406, 452, 30, "#9DB9C7") +
			circle(406, 452, 30, "none", 'stroke="#fff" stroke-width="8"') +
			path(
				"M452 750 H620 Q650 860 760 1000 H420 Q440 860 452 750 Z",
				"#EADCC5",
			) +
			[790, 836, 890, 950]
				.map((y, i) =>
					line(456 - i * 6, y, 640 + i * 28, y, "#D3C0A2", 4),
				)
				.join("") +
			tree(110, 800, 1.1) +
			tree(724, 770, 0.86) +
			Array.from({ length: 34 }, (_, i) =>
				circle(
					16 + ((i * 0.618034) % 1) * 384,
					768 + ((i * 0.754878) % 1) * 220,
					5 + (i % 3) * 2,
					[p.accent, "#fff", "#FFD36E"][i % 3]!,
					'opacity=".95"',
				),
			).join("") +
			shadow(key, 250, 922, 120, 14) +
			rect(150, 846, 200, 14, p.wood, 6) +
			rect(150, 790, 200, 12, p.wood, 6) +
			rect(150, 814, 200, 12, p.wood, 6) +
			rect(164, 790, 12, 132, p.metal, 4) +
			rect(324, 790, 12, 132, p.metal, 4)
		);
	},
};

/** One drawn picture. `palette` wraps around, so any number is a valid choice. */
export function drawScene(name: SceneName, palette = 0): string {
	const index =
		((palette % PALETTES.length) + PALETTES.length) % PALETTES.length;
	const p = PALETTES[index]!;
	const key = `${name}-${p.id}`;
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${defs(key, p)}${scenes[name](key, p)}</svg>`;
}
