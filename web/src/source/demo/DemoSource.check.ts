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

const fail = () => {
	throw new Error("blocked");
};
it.each([
	["is missing", undefined],
	["throws", { getItem: fail, setItem: fail, removeItem: fail }],
])("goes on in memory when storage %s", async (_, store) => {
	const source = new DemoSource(store);
	await source.vote("h01", "like", "k1");
	await source.vote("h02", "pass", "k2");
	expect(await source.matches()).toHaveLength(1);
	expect((await source.deck()).cards).toHaveLength(ids.length - 2);
});

it("keeps what both of two open tabs did, and never reuses a number", async () => {
	const store = memory();
	const old = new DemoSource(store);
	const other = new DemoSource(store);
	await other.vote("h01", "like", "a");
	await other.send("h01", "Hello", "m");
	await old.vote("h09", "like", "b");
	const seen = new DemoSource(store);
	expect(await seen.matches()).toMatchObject([
		{ id: "h09", number: 2 },
		{ id: "h01", number: 1 },
	]);
	expect(await seen.messages("h01")).toMatchObject([{ id: "m" }]);
});

it("does not undo a reset made in another tab", async () => {
	const store = memory();
	const old = new DemoSource(store);
	await old.vote("h01", "like", "a");
	await new DemoSource(store).reset();
	await old.vote("h02", "pass", "b");
	expect((await new DemoSource(store).deck()).cards).toHaveLength(
		ids.length - 1,
	);
});

it("lets the partner reply once, however many tabs are open", async () => {
	const store = memory();
	const one = new DemoSource(store);
	await one.vote("h01", "like", "a");
	await one.send("h01", "What about the terrace?", "m");
	const two = new DemoSource(store);
	vi.advanceTimersByTime(10_000);
	for (const source of [one, two, new DemoSource(store)])
		expect(await source.messages("h01")).toHaveLength(2);
});

it("loses nothing when a save fails", async () => {
	const store = memory();
	const source = new DemoSource(store);
	await source.vote("h01", "like", "a");
	store.setItem = () => {
		throw new Error("full");
	};
	await source.vote("h02", "pass", "b");
	await source.vote("h03", "pass", "c");
	expect((await source.deck()).cards).toHaveLength(ids.length - 3);
});

it("drops what was pending when another tab has undone the vote", async () => {
	const store = memory();
	const one = new DemoSource(store);
	await one.vote(unseen, "like", "a");
	await new DemoSource(store).undo("b");
	vi.advanceTimersByTime(PARTNER_DELAY);
	expect((await new DemoSource(store).deck()).cards).toHaveLength(ids.length);
});
