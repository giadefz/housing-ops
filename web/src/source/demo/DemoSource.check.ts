import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DemoSource, PARTNER_DELAY } from "./DemoSource";
import { DEMO_HOMES } from "./homes";
import { decide, SENDS, startingVotes } from "./partner";

const ids = DEMO_HOMES.map((h) => h.id);
const sofia = startingVotes(ids);
const unseen = ids.find((id) => !sofia.has(id) && decide(id) === "like")!;

function memory(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
	const items = new Map<string, string>();
	return {
		getItem: (key) => items.get(key) ?? null,
		setItem: (key, value) => void items.set(key, value),
		removeItem: (key) => void items.delete(key),
	};
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("applies a write once, however often its key arrives", async () => {
	const source = new DemoSource(memory());
	await source.vote("h01", "like", "k1");
	await source.vote("h02", "like", "k1");
	expect((await source.deck()).cards).toHaveLength(ids.length - 1);
	expect(await source.matches()).toHaveLength(1);
});

it("closes the match when the vote that made it is undone", async () => {
	const source = new DemoSource(memory());
	await source.vote("h01", "like", "k1");
	await source.acknowledge("h01", "k2");
	expect(await source.undo("k3")).toMatchObject({ homeId: "h01" });
	expect(await source.matches()).toEqual([]);
	await source.vote("h01", "like", "k4");
	expect(await source.matches()).toMatchObject([{ announced: false }]);
});

it("matches later, when the partner looks at a home she had not seen", async () => {
	const source = new DemoSource(memory());
	const heard = vi.fn();
	source.subscribe(heard);
	await source.boost(unseen, "k1");
	expect(await source.matches()).toEqual([]);
	vi.advanceTimersByTime(PARTNER_DELAY);
	expect(await source.matches()).toMatchObject([{ id: unseen }]);
	expect(heard).toHaveBeenCalled();
});

it("forgets a pending look when the vote is undone first", async () => {
	const source = new DemoSource(memory());
	const heard = vi.fn();
	source.subscribe(heard);
	await source.vote(unseen, "like", "k1");
	await source.undo("k2");
	vi.advanceTimersByTime(PARTNER_DELAY);
	expect(heard).not.toHaveBeenCalled();
});

it("puts the home the partner sends at the front of the deck", async () => {
	const source = new DemoSource(memory());
	await source.vote("h01", "pass", "k1");
	await source.vote("h02", "pass", "k2");
	vi.advanceTimersByTime(PARTNER_DELAY);
	expect((await source.deck()).cards[0]).toMatchObject({
		home: { id: SENDS.homeId },
		partner: "sent",
	});
});

it("never tells that the partner passed a home", async () => {
	const passed = ids.filter((id) => sofia.get(id) === "pass");
	const source = new DemoSource(memory());
	for (const id of passed)
		expect(await source.home(id)).not.toHaveProperty("partner");
});

it("keeps votes across a reload, and a reset forgets them", async () => {
	const store = memory();
	await new DemoSource(store).vote("h01", "like", "k1");
	const again = new DemoSource(store);
	expect(await again.matches()).toHaveLength(1);
	await again.reset();
	expect((await new DemoSource(store).deck()).cards).toHaveLength(ids.length);
});

it("works when storage throws", async () => {
	const fail = () => {
		throw new Error("blocked");
	};
	const source = new DemoSource({
		getItem: fail,
		setItem: fail,
		removeItem: fail,
	});
	await source.vote("h01", "like", "k1");
	expect(await source.matches()).toHaveLength(1);
});
