import fs from "node:fs";
import path from "node:path";
import { WebPushError, generateVAPIDKeys, sendNotification } from "web-push";
import { z } from "zod";
import { errorMessage } from "../../../core/errors/message.js";
import type { ApplicationPort } from "../../../core/ports/application.port.js";
import type { MatchedOffer } from "../../../core/ports/store.port.js";
import { ok } from "../shared/result.js";
import type { Route } from "./router.js";
import { requireActor, respond } from "./routes/parse.js";

const TICK_MS = 60_000;
const SEND_TIMEOUT_MS = 10_000;
const TTL_SECONDS = 24 * 60 * 60;
/** Homes looked at in one check; more than this is "100+". */
const MOST_HOMES = 100;
const MOST_DEVICES = 10;

/** The browsers' own push services. The server posts to these addresses only. */
const PUSH_HOSTS = [
	/^fcm\.googleapis\.com$/,
	/(^|\.)push\.apple\.com$/,
	/(^|\.)push\.services\.mozilla\.com$/,
	/(^|\.)notify\.windows\.com$/,
];

function isPushService(endpoint: string): boolean {
	if (!URL.canParse(endpoint)) return false;
	const { protocol, hostname, port } = new URL(endpoint);
	return (
		protocol === "https:" &&
		port === "" &&
		PUSH_HOSTS.some((host) => host.test(hostname))
	);
}

const EndpointSchema = z.object({
	endpoint: z.string().max(2048).refine(isPushService, {
		message: "endpoint is not a known push service",
	}),
});

const DeviceSchema = EndpointSchema.extend({
	keys: z.object({
		p256dh: z.string().regex(/^[\w-]{87}=?$/),
		auth: z.string().regex(/^[\w-]{22}(==)?$/),
	}),
});

const WatchedSchema = z.object({
	devices: z.array(DeviceSchema),
	/** Homes that entered the feed up to here have been told about. */
	homesAt: z.string(),
	/** "offer member" for each match already told about. */
	matches: z.array(z.string()),
});

const StateSchema = z.object({
	publicKey: z.string(),
	privateKey: z.string(),
	members: z.record(z.string(), WatchedSchema),
});

type Device = z.infer<typeof DeviceSchema>;
type Watched = z.infer<typeof WatchedSchema>;
type State = z.infer<typeof StateSchema>;

/** What a phone shows. A newer note with the same tag takes the place of the older one. */
export interface PushNote {
	title: string;
	body: string;
	tag: string;
}

/** `later` is worth another try, `gone` means the device will never answer again. */
export type PushOutcome = "sent" | "later" | "gone" | "refused";

/** Delivers one note. */
export type PushSender = (
	device: Device,
	note: PushNote,
	keys: { publicKey: string; privateKey: string },
) => Promise<PushOutcome>;

/** A note on its way to one device. */
interface Letter {
	memberId: string;
	device: Device;
	note: PushNote;
	until: number;
}

export interface PushOptions {
	app: ApplicationPort;
	/** Where the keys and the devices are kept. Only this process writes it. */
	file: string;
	publicUrl: string;
	log: (message: string) => void;
	send?: PushSender;
}

export interface Push {
	/** The application, with every reaction followed by a look at the matches it made. */
	app: ApplicationPort;
	routes: Route[];
	/** One round: tells every member with a device what is new. */
	tick(): Promise<void>;
	/** Runs a round every minute, for as long as the process lives. */
	start(): void;
}

/** Web push for new homes and new matches, read through the application port. */
export function createPush(options: PushOptions): Push {
	const { app, file, log } = options;
	const send = options.send ?? webPushSender(options.publicUrl);
	const state = readState(file, log);
	/** New homes counted last time: they are told once a round finds no more of them. */
	const pending = new Map<string, number>();
	const outbox: Letter[] = [];
	let line: Promise<unknown> = Promise.resolve();
	let posting: Promise<void> = Promise.resolve();

	/** One thing at a time: a round and a switch never write over each other. */
	const inLine = <T>(work: () => Promise<T>): Promise<T> => {
		const done = line.then(work);
		line = done.catch(() => {});
		return done;
	};
	const save = () => writeState(file, state);

	/** Puts a note in the outbox for each device of the member. */
	async function tell(memberId: string, note: PushNote): Promise<void> {
		const until = Date.now() + TTL_SECONDS * 1000;
		for (const device of state.members[memberId]?.devices ?? []) {
			// It takes the place of the one still waiting, as it would on the screen.
			const old = outbox.findIndex(
				(letter) =>
					letter.device.endpoint === device.endpoint &&
					letter.note.tag === note.tag,
			);
			if (old >= 0) outbox.splice(old, 1);
			outbox.push({ memberId, device, note, until });
		}
	}

	const has = (memberId: string, endpoint: string): boolean =>
		state.members[memberId]?.devices.some(
			(device) => device.endpoint === endpoint,
		) ?? false;

	/** Sends the outbox, outside the line: a slow push service holds back no switch. */
	async function post(): Promise<void> {
		await Promise.all(
			outbox.splice(0).map(async (letter) => {
				const { memberId, device, note, until } = letter;
				// Switched off, or passed to somebody else, while it waited.
				if (!has(memberId, device.endpoint)) return;
				const outcome = await send(device, note, state).catch(
					(error: unknown): PushOutcome => {
						log(`push failed: ${errorMessage(error)}`);
						return "refused";
					},
				);
				if (outcome === "later" && Date.now() < until)
					outbox.push(letter);
				if (outcome === "gone")
					await inLine(async () => {
						removeDevice(device.endpoint);
						save();
					});
			}),
		);
	}

	const deliver = (): Promise<void> => {
		const done = posting.then(post);
		// One that fails must not stop the next ones.
		posting = done.catch(() => {});
		return done;
	};

	function forget(memberId: string): void {
		delete state.members[memberId];
		pending.delete(memberId);
	}

	/** Counts the homes that entered the feed after the member's mark, and finds the newest moment. */
	async function newHomes(
		memberId: string,
		{ homesAt }: Watched,
	): Promise<{ count: number; newest: string }> {
		const { offers } = await app.listQueue({
			memberId,
			queue: { status: "to-evaluate", limit: MOST_HOMES },
		});
		let count = 0;
		let newest = homesAt;
		for (const { id } of offers) {
			const { feed } = await app.getOffer({ memberId, offerId: id });
			// The queue starts from the newest: the first old one ends the search.
			if (feed === undefined || feed.addedAt <= homesAt) break;
			if (feed.addedAt > newest) newest = feed.addedAt;
			count += 1;
		}
		return { count, newest };
	}

	async function newMatches(
		memberId: string,
		watched: Watched,
	): Promise<MatchedOffer[]> {
		const { matches } = await app.listMatches({ memberId });
		const known = new Set(watched.matches);
		watched.matches = matches.flatMap(matchKeys);
		return matches.filter((match) =>
			matchKeys(match).some((key) => !known.has(key)),
		);
	}

	async function checkHomes(
		memberId: string,
		watched: Watched,
	): Promise<void> {
		const { count, newest } = await newHomes(memberId, watched);
		const before = pending.get(memberId) ?? 0;
		if (count > before) {
			pending.set(memberId, count);
			return;
		}
		pending.delete(memberId);
		if (count === 0) return;
		watched.homesAt = newest;
		await tell(memberId, homesNote(count));
	}

	async function checkMatches(
		memberId: string,
		watched: Watched,
	): Promise<void> {
		for (const match of await newMatches(memberId, watched))
			await tell(memberId, matchNote(match));
	}

	/** Runs a check for each watched member: one that fails does not stop the others. */
	async function round(
		check: (memberId: string, watched: Watched) => Promise<void>,
	): Promise<void> {
		const before = JSON.stringify(state);
		for (const [memberId, watched] of Object.entries(state.members)) {
			try {
				await check(memberId, watched);
			} catch (error) {
				log(`push check failed: ${errorMessage(error)}`);
			}
		}
		if (JSON.stringify(state) !== before) save();
	}

	/** Whoever has gone from the instance is told nothing more. */
	async function dropStrangers(): Promise<void> {
		const watched = Object.keys(state.members);
		if (watched.length === 0) return;
		const { members } = await app.listMembers();
		const known = new Set(members.map(({ id }) => id));
		const gone = watched.filter((id) => !known.has(id));
		gone.forEach(forget);
		if (gone.length > 0) save();
	}

	const tick = () =>
		inLine(async () => {
			await dropStrangers();
			await round(async (memberId, watched) => {
				await checkMatches(memberId, watched);
				await checkHomes(memberId, watched);
			});
		}).then(deliver);

	/** After a reaction: the others hear of the match at once, its author has it on screen. */
	const reacted = (author: string) =>
		inLine(() =>
			round(async (memberId, watched) => {
				if (memberId === author) await newMatches(memberId, watched);
				else await checkMatches(memberId, watched);
			}),
		).then(deliver);

	/** Takes a device away from everybody: a phone belongs to who is signed in on it. */
	function removeDevice(endpoint: string, except?: string): void {
		for (const [memberId, watched] of Object.entries(state.members)) {
			if (memberId === except) continue;
			watched.devices = watched.devices.filter(
				(device) => device.endpoint !== endpoint,
			);
			if (watched.devices.length === 0) forget(memberId);
		}
	}

	async function add(memberId: string, device: Device): Promise<void> {
		removeDevice(device.endpoint, memberId);
		let watched = state.members[memberId];
		if (watched === undefined) {
			// From here on: what is already there is not news.
			watched = {
				devices: [],
				homesAt: new Date().toISOString(),
				matches: [],
			};
			await newMatches(memberId, watched);
			state.members[memberId] = watched;
		}
		watched.devices = [
			...watched.devices.filter(
				({ endpoint }) => endpoint !== device.endpoint,
			),
			device,
		].slice(-MOST_DEVICES);
		save();
	}

	const routes: Route[] = [
		{
			method: "GET",
			path: "/me/push",
			access: "member",
			handle: async (context) => {
				const watched = state.members[requireActor(context).memberId];
				return ok({
					publicKey: state.publicKey,
					devices:
						watched?.devices.map(({ endpoint }) => endpoint) ?? [],
				});
			},
		},
		{
			method: "POST",
			path: "/me/push",
			access: "member",
			handle: (context) =>
				respond(DeviceSchema, context.body, async (device) => {
					const { memberId } = requireActor(context);
					await inLine(() => add(memberId, device));
					return { on: true };
				}),
		},
		{
			method: "DELETE",
			path: "/me/push",
			access: "member",
			handle: (context) =>
				respond(EndpointSchema, context.body, async ({ endpoint }) => {
					await inLine(async () => {
						removeDevice(endpoint);
						save();
					});
					return { on: false };
				}),
		},
	];

	return {
		app: {
			...app,
			interact: async (command) => {
				const result = await app.interact(command);
				reacted(command.memberId).catch((error: unknown) =>
					log(`push failed: ${errorMessage(error)}`),
				);
				return result;
			},
		},
		routes,
		tick,
		start: () => {
			let timer: NodeJS.Timeout;
			const next = () => {
				timer = setTimeout(() => {
					tick()
						.catch((error: unknown) =>
							log(`push round failed: ${errorMessage(error)}`),
						)
						.finally(next);
				}, TICK_MS);
				timer.unref();
			};
			next();
		},
	};
}

const matchKeys = ({ offer, likedBy }: MatchedOffer): string[] =>
	likedBy.map(({ memberId }) => `${offer.id} ${memberId}`);

function homesNote(count: number): PushNote {
	const many = count >= MOST_HOMES ? `${MOST_HOMES}+` : String(count);
	return {
		title: count === 1 ? "A new home" : `${many} new homes`,
		body: "They pass your search. Have a look before the others do.",
		tag: "homes",
	};
}

function matchNote({ offer, likedBy }: MatchedOffer): PushNote {
	const names = likedBy.map(({ name }) => name).join(" and ");
	return {
		title: "It's a match!",
		body: `You and ${names} both like ${offer.addressShort}.`,
		tag: `match ${offer.id}`,
	};
}

function webPushSender(publicUrl: string): PushSender {
	// Apple refuses a contact that is not an https or mailto address.
	const subject = publicUrl.startsWith("https://")
		? publicUrl
		: "https://github.com/giadefz/housing-ops";
	return async (device, note, { publicKey, privateKey }) => {
		try {
			await sendNotification(device, JSON.stringify(note), {
				TTL: TTL_SECONDS,
				timeout: SEND_TIMEOUT_MS,
				vapidDetails: { subject, publicKey, privateKey },
			});
			return "sent";
		} catch (error) {
			// No answer at all is the network's fault, not the device's.
			if (!(error instanceof WebPushError)) return "later";
			const { statusCode } = error;
			if (statusCode === 404 || statusCode === 410) return "gone";
			if (statusCode === 429 || statusCode >= 500) return "later";
			throw error;
		}
	};
}

/** A file that cannot be read costs the switches, never the whole service. */
function readState(file: string, log: (message: string) => void): State {
	try {
		if (fs.existsSync(file))
			return StateSchema.parse(JSON.parse(fs.readFileSync(file, "utf8")));
	} catch (error) {
		log(`push state is unreadable, starting anew: ${errorMessage(error)}`);
	}
	return { ...generateVAPIDKeys(), members: {} };
}

/** Written aside and then renamed: a stop halfway leaves the old file whole. */
function writeState(file: string, state: State): void {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const aside = `${file}.new`;
	fs.writeFileSync(aside, JSON.stringify(state), { mode: 0o600 });
	fs.renameSync(aside, file);
}
