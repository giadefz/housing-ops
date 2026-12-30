import { burstFrom } from "./burst";

/** What can be heard and felt. The sounds are made on the phone: there is no file to download. */
export type Cue =
	| "yes"
	| "no"
	| "save"
	| "back"
	/** The finger has gone far enough: letting go counts. */
	| "near"
	| "knock"
	| "door"
	| "match"
	/** One heart under the finger: each one is the next note of a tune. */
	| "heart"
	/** Nothing left to vote. */
	| "done";

/** Milliseconds of buzz and of rest. */
const BUZZ: Partial<Record<Cue, number | number[]>> = {
	yes: 14,
	no: 10,
	save: 8,
	near: 6,
	knock: [18, 150, 18],
	match: [30, 60, 30, 60, 70],
	heart: 8,
};

const KEY = "casamatch-sounds";
let on = read();

function read(): boolean {
	try {
		return localStorage.getItem(KEY) !== "off";
	} catch {
		return true;
	}
}

export const soundsOn = (): boolean => on;

export function setSounds(next: boolean): void {
	on = next;
	try {
		if (next) localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, "off");
	} catch {
		// Without a place to keep it, it lasts until the page closes.
	}
}

const load = () => import("./sounds");

/** So that the first vote is already heard: a phone lets a page sound only from a touch. */
export function readySounds(): void {
	void load().then(
		(sounds) => sounds.unlock(),
		() => {},
	);
}

/** Never waited for, and never an error. */
export function play(cue: Cue): void {
	const buzz = BUZZ[cue];
	// Chrome refuses it, with a line in the console, before the first touch.
	if (buzz && navigator.userActivation?.hasBeenActive)
		navigator.vibrate?.(buzz);
	if (on)
		void load().then(
			(sounds) => sounds.sound(cue),
			() => {},
		);
}

/** A cue with hearts and paper that fly out of something on the page. */
export function cheer(
	cue: Cue,
	from: Element | null | undefined,
	options?: Parameters<typeof burstFrom>[1],
): void {
	play(cue);
	burstFrom(from, options);
}
