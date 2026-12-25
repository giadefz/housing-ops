import { clean, MESSAGE_MAX, NAME_MAX } from "../../model/limits";
import { agreement, deckOrder, matchState } from "../../model/rules";
import type {
	Choice,
	Deck,
	DeckCard,
	Home,
	Match,
	Me,
	Message,
	PartnerSignal,
	Stats,
	Undone,
} from "../../model/types";
import type { HomeSource } from "../HomeSource";
import { DEMO_HOMES } from "./homes";
import { decide, SENDS, startingVotes } from "./partner";
import { messagesOf, post, sofiaTasks } from "./chat";
import { VIEWING_REQUEST } from "./sofia";
import {
	fresh,
	KEPT_KEYS,
	load,
	STORAGE_KEY,
	type Saved,
	type Store,
} from "./store";

export { STORAGE_KEY } from "./store";
/** How long Sofia takes to look at a home. */
export const PARTNER_DELAY = 2500;

/** The saved text, or undefined when storage cannot be read. */
function stored(store: Store | undefined): string | null | undefined {
	try {
		return store?.getItem(STORAGE_KEY) ?? null;
	} catch {
		return undefined;
	}
}

/** The demo: invented homes and a simulated partner, all inside the browser. */
export class DemoSource implements HomeSource {
	private saved: Saved;
	/** The last text this tab read or wrote: a different one is another tab's work. */
	private synced: string | null;
	private readonly known: ReadonlySet<string>;
	private readonly first: Map<string, Choice>;
	private readonly listeners = new Set<() => void>();
	private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

	constructor(
		private readonly store?: Store,
		private readonly homes: readonly Home[] = DEMO_HOMES,
	) {
		const ids = homes.map((h) => h.id);
		this.known = new Set(ids);
		this.synced = stored(store) ?? null;
		this.saved = load(this.synced, this.known);
		this.first = startingVotes(ids);
		// Brings an older or damaged save up to date.
		if (this.synced !== null) this.settle();
		this.plan();
		// Where there is a window, another tab says when it has saved.
		globalThis.addEventListener?.("storage", ({ key }) => {
			if (key === STORAGE_KEY || key === null) this.follow();
		});
	}

	async me(): Promise<Me> {
		return {
			name: this.saved.name ?? "Luca",
			partner: { name: "Sofia" },
		};
	}

	async deck(): Promise<Deck> {
		const cards = deckOrder(this.homes, this.mine(), this.saved.sent).map(
			(home) => this.card(home),
		);
		return {
			cards,
			total: this.homes.length,
			canUndo: this.saved.votes.length > 0,
		};
	}

	async home(id: string): Promise<DeckCard | null> {
		const home = this.homes.find((h) => h.id === id);
		return home ? this.card(home) : null;
	}

	async vote(homeId: string, choice: Choice, key: string): Promise<void> {
		this.write(key, () => this.record(homeId, choice, false));
	}

	async boost(homeId: string, key: string): Promise<void> {
		this.write(key, () => this.record(homeId, "like", true));
	}

	async undo(key: string): Promise<Undone | null> {
		let undone: Undone | null = null;
		this.write(key, () => {
			const last = this.saved.votes.pop();
			if (last)
				undone = {
					homeId: last.id,
					choice: last.choice,
					boosted: last.boosted,
				};
		});
		return undone;
	}

	async matches(): Promise<Match[]> {
		return this.saved.matched
			.map((id) => this.match(id))
			.reverse()
			.sort((a, b) => Number(b.mineFavourite) - Number(a.mineFavourite));
	}

	async conversations(): Promise<Match[]> {
		return this.saved.threads
			.map(({ id, born }) => {
				const match = this.match(id);
				return { match, at: match.last?.sentAt ?? born };
			})
			.filter(({ match }) => match.inCommon || match.last)
			.sort((a, b) => b.at - a.at || b.match.number - a.match.number)
			.map(({ match }) => match);
	}

	async acknowledge(matchId: string, key: string): Promise<void> {
		this.write(key, () => {
			if (!this.saved.announced.includes(matchId))
				this.saved.announced.push(matchId);
			const thread = this.saved.threads.find((t) => t.id === matchId);
			if (thread) thread.greet = true;
		});
	}

	async messages(matchId: string): Promise<Message[]> {
		return messagesOf(this.saved, matchId);
	}

	async send(matchId: string, text: string, key: string): Promise<Message> {
		this.follow();
		const kept = clean(text, MESSAGE_MAX);
		if (!kept || !this.saved.matched.includes(matchId))
			throw new Error("Message not sent");
		this.write(key, () => post(this.saved, matchId, key, "me", kept));
		return this.saved.messages.find((m) => m.id === key)!;
	}

	async read(matchId: string, key: string): Promise<void> {
		this.write(key, () => {
			const thread = this.saved.threads.find((t) => t.id === matchId);
			if (thread) thread.seen = messagesOf(this.saved, matchId).length;
		});
	}

	async requestViewing(matchId: string, key: string): Promise<void> {
		this.write(key, () => {
			// The id makes it once only, however many presses arrive.
			if (this.saved.matched.includes(matchId))
				post(
					this.saved,
					matchId,
					`viewing:${matchId}`,
					"me",
					VIEWING_REQUEST,
				);
		});
	}

	async rename(name: string, key: string): Promise<void> {
		const kept = clean(name, NAME_MAX);
		if (!kept) throw new Error("Name not kept");
		this.write(key, () => (this.saved.name = kept));
	}

	async stats(): Promise<Stats> {
		return {
			seen: this.saved.votes.length,
			inCommon: this.saved.matched.length,
			inTune: agreement(this.mine(), this.theirs()),
		};
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	/** Demo only: forget every vote and start again. */
	async reset(): Promise<void> {
		this.stop();
		this.saved = fresh();
		try {
			this.store?.removeItem(STORAGE_KEY);
			this.synced = null;
		} catch {
			// Nothing was stored.
		}
	}

	private mine(): Map<string, Choice> {
		return new Map(this.saved.votes.map((v) => [v.id, v.choice]));
	}

	private theirs(): Map<string, Choice> {
		return new Map([...this.first, ...this.saved.reactions]);
	}

	/** One home that is or was in common, as the screens see it. */
	private match(id: string): Match {
		const number = this.saved.threads.findIndex((t) => t.id === id) + 1;
		const seen = this.saved.threads[number - 1]?.seen;
		const messages = messagesOf(this.saved, id);
		const inCommon = this.saved.matched.includes(id);
		const mine = this.mine();
		const theirs = this.theirs();
		return {
			id,
			home: this.homes.find((h) => h.id === id)!,
			mineFavourite: mine.get(id) === "favourite",
			theirFavourite: theirs.get(id) === "favourite",
			announced: !inCommon || this.saved.announced.includes(id),
			inTune: agreement(mine, theirs),
			inCommon,
			number,
			opened: seen !== undefined,
			viewingRequested: messages.some((m) => m.id === `viewing:${id}`),
			unread: messages
				.slice(seen ?? 0)
				.filter((m) => m.from === "partner").length,
			last: messages.at(-1),
		};
	}

	private card(home: Home): DeckCard {
		const theirs = this.theirs().get(home.id);
		let partner: PartnerSignal | undefined;
		if (this.saved.sent.includes(home.id)) partner = "sent";
		else if (theirs === "favourite") partner = "favourite";
		else if (theirs === "like") partner = "liked";
		return partner ? { home, partner } : { home };
	}

	private record(id: string, choice: Choice, boosted: boolean): void {
		if (!this.homes.some((h) => h.id === id)) return;
		this.saved.votes = this.saved.votes.filter((v) => v.id !== id);
		this.saved.votes.push({ id, choice, boosted });
	}

	/**
	 * Takes up what another tab saved. A phone freezes tabs in the background, so
	 * the event alone can come too late: every write and timed action asks first.
	 */
	private follow(): void {
		const raw = stored(this.store);
		if (raw === undefined || raw === this.synced) return;
		this.synced = raw;
		this.saved = load(raw, this.known);
		this.stop();
		this.plan();
		// Later, so that the screen reads after the write that may be under way.
		queueMicrotask(() => this.tell());
	}

	private stop(): void {
		this.timers.forEach(clearTimeout);
		this.timers.clear();
	}

	private tell(): void {
		this.listeners.forEach((listener) => listener());
	}

	private write(key: string, change: () => void): void {
		this.follow();
		if (this.saved.keys.includes(key)) return;
		this.saved.keys = [...this.saved.keys, key].slice(-KEPT_KEYS);
		change();
		this.settle();
		this.plan();
	}

	/** Keeps the list of matches in step with both sets of votes, then saves. */
	private settle(): void {
		const mine = this.mine();
		const theirs = this.theirs();
		const isMatch = (id: string) =>
			matchState(mine.get(id), theirs.get(id));
		const kept = this.saved.matched.filter(isMatch);
		const added = [...mine.keys()].filter(
			(id) => isMatch(id) && !kept.includes(id),
		);
		this.saved.matched = [...kept, ...added];
		// A match that was undone and made again is announced again.
		this.saved.announced = this.saved.announced.filter(isMatch);
		// Threads are never removed, so a number is never used twice.
		for (const id of this.saved.matched) {
			if (!this.saved.threads.some((t) => t.id === id))
				this.saved.threads.push({ id, born: Date.now() });
		}
		try {
			const text = JSON.stringify(this.saved);
			this.store?.setItem(STORAGE_KEY, text);
			this.synced = text;
		} catch {
			// Storage is full or blocked: the demo goes on in memory.
		}
	}

	/** What Sofia still has to do. */
	private wanted(): Map<string, [delay: number, act: () => void]> {
		const theirs = this.theirs();
		const wanted = new Map<string, [delay: number, act: () => void]>();
		for (const { id, choice } of this.saved.votes) {
			if (choice !== "pass" && !theirs.has(id))
				wanted.set(`look:${id}`, [
					PARTNER_DELAY,
					() => this.saved.reactions.push([id, decide(id)]),
				]);
		}
		const { homeId, afterVotes } = SENDS;
		if (
			this.saved.votes.length >= afterVotes &&
			!this.saved.sent.includes(homeId) &&
			!this.mine().has(homeId)
		)
			wanted.set("send", [
				PARTNER_DELAY,
				() => this.saved.sent.push(homeId),
			]);
		for (const { name, delay, act } of sofiaTasks(this.saved, this.homes))
			wanted.set(name, [delay, act]);
		return wanted;
	}

	/** Starts what Sofia still has to do, and drops what no longer applies. */
	private plan(): void {
		const wanted = this.wanted();
		for (const [name, timer] of this.timers) {
			if (wanted.has(name)) continue;
			clearTimeout(timer);
			this.timers.delete(name);
		}
		for (const [name, [delay]] of wanted) {
			if (this.timers.has(name)) continue;
			this.timers.set(
				name,
				setTimeout(() => {
					this.timers.delete(name);
					this.follow();
					// Asked again: another tab may have done it, or undone its cause.
					this.wanted().get(name)?.[1]();
					this.settle();
					this.plan();
					this.tell();
				}, delay),
			);
		}
	}
}
