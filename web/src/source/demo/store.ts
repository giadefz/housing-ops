import { clean, NAME_MAX } from "../../model/limits";
import type { Choice, Message } from "../../model/types";

export const STORAGE_KEY = "casamatch.demo.v1";
export const KEPT_KEYS = 200;

export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** A home that has been in common at least once. Its place in the list is its number. */
export interface Thread {
	id: string;
	born: number;
	/** How many messages there were when I last read it. Absent: never opened. */
	seen?: number;
	/** The match screen has been shown, so Sofia may write first. */
	greet?: boolean;
}

export interface Saved {
	/** My votes, oldest first. */
	votes: { id: string; choice: Choice; boosted: boolean }[];
	/** Votes Sofia cast while the demo was running. */
	reactions: [string, Choice][];
	/** Homes she sent me. */
	sent: string[];
	/** Current matches, oldest first. */
	matched: string[];
	announced: string[];
	threads: Thread[];
	messages: Message[];
	keys: string[];
	name?: string;
}

export const fresh = (): Saved => ({
	votes: [],
	reactions: [],
	sent: [],
	matched: [],
	announced: [],
	threads: [],
	messages: [],
	keys: [],
});

type Loose = Record<string, unknown>;

const isObject = (v: unknown): v is Loose =>
	typeof v === "object" && v !== null && !Array.isArray(v);
const isChoice = (v: unknown): v is Choice =>
	v === "pass" || v === "like" || v === "favourite";

/** The elements of a stored list that have the right shape, the first of each id. */
function list<T>(
	value: unknown,
	ok: (v: unknown) => boolean,
	id: (item: T) => unknown = (item) => item,
): T[] {
	const found = new Map<unknown, T>();
	if (Array.isArray(value))
		for (const item of value as T[])
			if (ok(item) && !found.has(id(item))) found.set(id(item), item);
	return [...found.values()];
}

/** Reads a save without trusting it: whatever does not fit is left out. */
export function load(raw: string | null, homes: ReadonlySet<string>): Saved {
	let data: unknown;
	try {
		data = JSON.parse(raw ?? "null");
	} catch {
		return fresh();
	}
	if (!isObject(data)) return fresh();
	const isHome = (v: unknown) => typeof v === "string" && homes.has(v);
	const about = (v: unknown): v is Loose => isObject(v) && isHome(v["id"]);
	const byId = (item: { id: string }) => item.id;
	const name = data["name"];
	return {
		votes: list<Saved["votes"][number]>(
			data["votes"],
			(v) =>
				about(v) &&
				isChoice(v["choice"]) &&
				typeof v["boosted"] === "boolean",
			byId,
		),
		reactions: list<[string, Choice]>(
			data["reactions"],
			(v) => Array.isArray(v) && isHome(v[0]) && isChoice(v[1]),
			(pair) => pair[0],
		),
		sent: list(data["sent"], isHome),
		matched: list(data["matched"], isHome),
		announced: list(data["announced"], isHome),
		threads: list<Thread>(
			data["threads"],
			(v) => about(v) && Number.isFinite(v["born"]),
			byId,
		),
		messages: list<Message>(
			data["messages"],
			(v) =>
				isObject(v) &&
				typeof v["id"] === "string" &&
				isHome(v["matchId"]) &&
				(v["from"] === "me" || v["from"] === "partner") &&
				typeof v["text"] === "string" &&
				v["text"] !== "" &&
				Number.isFinite(v["sentAt"]),
			byId,
		),
		keys: list<string>(data["keys"], (v) => typeof v === "string").slice(
			-KEPT_KEYS,
		),
		name: typeof name === "string" ? clean(name, NAME_MAX) : undefined,
	};
}
