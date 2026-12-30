import type { Cue } from "./play";

/** Notes of a major pentatonic scale: whatever comes after whatever, it sounds right. */
const TUNE = [
	523.25, 659.25, 783.99, 880, 1046.5, 880, 783.99, 1046.5, 1174.66, 1318.51,
	1046.5, 1567.98,
];

let context: AudioContext | undefined;
let out: AudioNode | undefined;
let heart = 0;

function open(): AudioContext | undefined {
	if (context) return context;
	try {
		context = new AudioContext({ latencyHint: "interactive" });
	} catch {
		return undefined;
	}
	out = room(context);
	return context;
}

/** A small room: a soft echo, and a limit so that many hearts at once never crackle. */
export function room(on: BaseAudioContext): AudioNode {
	const master = on.createGain();
	master.gain.value = 0.5;
	const limit = on.createDynamicsCompressor();
	limit.threshold.value = -14;
	limit.ratio.value = 8;
	const echo = on.createDelay(0.5);
	echo.delayTime.value = 0.17;
	const again = on.createGain();
	again.gain.value = 0.24;
	const soft = on.createBiquadFilter();
	soft.type = "lowpass";
	soft.frequency.value = 2400;
	master.connect(limit);
	master.connect(echo).connect(soft).connect(again).connect(echo);
	again.connect(limit);
	limit.connect(on.destination);
	return master;
}

/** Called once: the first touch wakes the sound up. */
export function unlock(): void {
	const wake = () => {
		const audio = open();
		if (audio?.state === "suspended") void audio.resume().catch(() => {});
	};
	if (navigator.userActivation?.isActive) wake();
	for (const touch of ["pointerup", "keydown"])
		window.addEventListener(touch, wake, { capture: true });
}

export function sound(cue: Cue): void {
	const audio = open();
	if (!audio || !out) return;
	// Never in a queue: a sound that comes late is worse than none.
	if (audio.state !== "running") {
		void audio.resume().catch(() => {});
		if (!navigator.userActivation?.isActive) return;
	}
	score(audio, out, cue, audio.currentTime + 0.01);
}

/** Writes one cue from `at` on. */
export function score(
	on: BaseAudioContext,
	to: AudioNode,
	cue: Cue,
	at: number,
): void {
	const pluck = (hz: number, after = 0, loud = 0.3, long = 0.5) => {
		// A marimba: the note, and a short bright one two octaves up.
		tone(on, to, "sine", hz, hz, at + after, loud, long);
		tone(on, to, "sine", hz * 4, hz * 4, at + after, loud * 0.22, 0.09);
	};
	const wood = (after: number, loud: number) => {
		tone(on, to, "triangle", 210, 95, at + after, loud, 0.13);
		air(on, to, 900, 500, at + after, loud * 0.35, 0.04);
	};
	switch (cue) {
		case "yes":
			// A quick leap up, with a sparkle where it lands.
			for (const [index, hz] of [
				523.25, 659.25, 783.99, 1046.5,
			].entries())
				pluck(hz, index * 0.055, 0.26 + index * 0.03, 0.4);
			pluck(1567.98, 0.23, 0.26, 0.6);
			pluck(2093, 0.29, 0.14, 0.8);
			break;
		case "no":
			// The "wrong" of a quiz: two low buzzes, the second one lower and longer.
			for (const [after, hz, long] of [
				[0, 185, 0.13],
				[0.16, 139, 0.3],
			] as const)
				// Two voices a little out of tune: that is what sounds wrong.
				for (const voice of [hz, hz * 1.06])
					tone(
						on,
						to,
						"sawtooth",
						voice,
						voice * 0.94,
						at + after,
						0.3,
						long,
					);
			break;
		case "save":
			pluck(1174.66, 0, 0.14, 0.7);
			pluck(1760, 0.06, 0.12, 0.9);
			break;
		case "back":
			air(on, to, 500, 1900, at, 0.25, 0.17);
			pluck(523.25, 0.05, 0.28, 0.35);
			break;
		case "near":
			tone(on, to, "sine", 1500, 1000, at, 0.22, 0.04);
			break;
		case "knock":
			wood(0, 0.55);
			wood(0.17, 0.6);
			break;
		case "door":
			air(on, to, 260, 1700, at, 0.8, 0.65);
			tone(on, to, "sine", 130.81, 261.63, at, 0.24, 0.65);
			break;
		case "match":
			for (const [index, hz] of [130.81, 196, 329.63].entries())
				tone(on, to, "sine", hz, hz, at, 0.16 - index * 0.03, 2.4);
			for (const [index, hz] of [
				523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98,
			].entries())
				pluck(hz, index * 0.085, 0.24, 1.1);
			pluck(2093, 0.62, 0.1, 1.4);
			break;
		case "heart":
			pluck(TUNE[heart++ % TUNE.length]!, 0, 0.42, 0.7);
			break;
		case "done":
			for (const [index, hz] of [523.25, 783.99, 1046.5].entries())
				pluck(hz, index * 0.13, 0.22, 0.9);
			break;
	}
}

/** One note that goes from a pitch to another while it fades. */
function tone(
	on: BaseAudioContext,
	to: AudioNode,
	type: OscillatorType,
	from: number,
	until: number,
	at: number,
	loud: number,
	long: number,
): void {
	const voice = on.createOscillator();
	voice.type = type;
	voice.frequency.setValueAtTime(from, at);
	if (until !== from)
		voice.frequency.exponentialRampToValueAtTime(until, at + long);
	voice.connect(fading(on, to, at, loud, long));
	voice.start(at);
	voice.stop(at + long + 0.05);
}

/** Moving air: noise through a filter that slides. */
function air(
	on: BaseAudioContext,
	to: AudioNode,
	from: number,
	until: number,
	at: number,
	loud: number,
	long: number,
): void {
	const length = Math.ceil(on.sampleRate * (long + 0.05));
	const noise = on.createBuffer(1, length, on.sampleRate);
	const data = noise.getChannelData(0);
	for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
	const source = on.createBufferSource();
	source.buffer = noise;
	const filter = on.createBiquadFilter();
	filter.type = "bandpass";
	filter.Q.value = 0.9;
	filter.frequency.setValueAtTime(from, at);
	filter.frequency.exponentialRampToValueAtTime(until, at + long);
	source.connect(filter).connect(fading(on, to, at, loud, long));
	source.start(at);
}

/** Up at once, then down: with no edge that could click. */
function fading(
	on: BaseAudioContext,
	to: AudioNode,
	at: number,
	loud: number,
	long: number,
): GainNode {
	const gain = on.createGain();
	gain.gain.setValueAtTime(0.0001, at);
	gain.gain.exponentialRampToValueAtTime(
		loud,
		at + Math.min(0.012, long / 4),
	);
	gain.gain.exponentialRampToValueAtTime(0.0001, at + long);
	gain.connect(to);
	return gain;
}
