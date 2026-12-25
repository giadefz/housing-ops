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
	Undone,
} from "../../model/types";
import type { HomeSource } from "../HomeSource";
import { DEMO_HOMES } from "./homes";
import { decide, SENDS, startingVotes } from "./partner";

export const STORAGE_KEY = "casamatch.demo.v1";
/** How long Sofia takes to look at a home. */
export const PARTNER_DELAY = 2500;
const KEPT_KEYS = 200;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

interface Saved {
	/** My votes, oldest first. */
	votes: { id: string; choice: Choice; boosted: boolean }[];
	/** Votes Sofia cast while the demo was running. */
	reactions: [string, Choice][];
	/** Homes she sent me. */
	sent: string[];
	/** Current matches, oldest first. */
	matched: string[];
	announced: string[];
	messages: Message[];
	keys: string[];
}

const fresh = (): Saved => ({
	votes: [],
	reactions: [],
	sent: [],
	matched: [],
	announced: [],
	messages: [],
	keys: [],
});

function load(store: Store | undefined): Saved {
	try {
		const parsed: unknown = JSON.parse(
			store?.getItem(STORAGE_KEY) ?? "null",
		);
		if (parsed && typeof parsed === "object") {
			const saved = { ...fresh(), ...(parsed as Partial<Saved>) };
			if (Object.values(saved).every(Array.isArray)) return saved;
		}
	} catch {
		// Storage is blocked or damaged: start over, in memory.
	}
	return fresh();
}

/** The demo: invented homes and a simulated partner, all inside the browser. */
export class DemoSource implements HomeSource {
	private saved: Saved;
	private readonly first: Map<string, Choice>;
	private readonly listeners = new Set<() => void>();
	private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

	constructor(
		private readonly store?: Store,
		private readonly homes: readonly Home[] = DEMO_HOMES,
	) {
		this.saved = load(store);
		this.first = startingVotes(homes.map((h) => h.id));
		this.plan();
	}

	async me(): Promise<Me> {
		return { name: "Luca", partner: { name: "Sofia" } };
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
		const mine = this.mine();
		const theirs = this.theirs();
		const inTune = agreement(mine, theirs);
		return this.saved.matched
			.map((id) => ({
				id,
				home: this.homes.find((h) => h.id === id)!,
				mineFavourite: mine.get(id) === "favourite",
				theirFavourite: theirs.get(id) === "favourite",
				announced: this.saved.announced.includes(id),
				inTune,
			}))
			.reverse()
			.sort((a, b) => Number(b.mineFavourite) - Number(a.mineFavourite));
	}

	async acknowledge(matchId: string, key: string): Promise<void> {
		this.write(key, () => {
			if (!this.saved.announced.includes(matchId))
				this.saved.announced.push(matchId);
		});
	}

	async messages(matchId: string): Promise<Message[]> {
		return this.saved.messages.filter((m) => m.matchId === matchId);
	}

	async send(matchId: string, text: string, key: string): Promise<Message> {
		this.write(key, () => {
			this.saved.messages.push({
				id: key,
				matchId,
				from: "me",
				text,
				sentAt: Date.now(),
			});
		});
		return this.saved.messages.find((m) => m.id === key)!;
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	/** Demo only: forget every vote and start again. */
	async reset(): Promise<void> {
		this.timers.forEach(clearTimeout);
		this.timers.clear();
		this.saved = fresh();
		try {
			this.store?.removeItem(STORAGE_KEY);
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

	private write(key: string, change: () => void): void {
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
		try {
			this.store?.setItem(STORAGE_KEY, JSON.stringify(this.saved));
		} catch {
			// Storage is full or blocked: the demo goes on in memory.
		}
	}

	/** Starts what Sofia still has to do, and drops what no longer applies. */
	private plan(): void {
		const theirs = this.theirs();
		const wanted = new Map<string, () => void>();
		for (const { id, choice } of this.saved.votes) {
			if (choice !== "pass" && !theirs.has(id))
				wanted.set(`look:${id}`, () => {
					this.saved.reactions.push([id, decide(id)]);
				});
		}
		const { homeId, afterVotes } = SENDS;
		if (
			this.saved.votes.length >= afterVotes &&
			!this.saved.sent.includes(homeId) &&
			!this.mine().has(homeId)
		)
			wanted.set("send", () => this.saved.sent.push(homeId));

		for (const [name, timer] of this.timers) {
			if (wanted.has(name)) continue;
			clearTimeout(timer);
			this.timers.delete(name);
		}
		for (const [name, act] of wanted) {
			if (this.timers.has(name)) continue;
			this.timers.set(
				name,
				setTimeout(() => {
					this.timers.delete(name);
					act();
					this.settle();
					this.listeners.forEach((listener) => listener());
				}, PARTNER_DELAY),
			);
		}
	}
}
