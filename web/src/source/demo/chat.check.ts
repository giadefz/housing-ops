import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DemoSource } from "./DemoSource";
import { DEMO_HOMES } from "./homes";
import { replyTo } from "./sofia";
import { STORAGE_KEY } from "./store";

/** Longer than Sofia ever takes. */
const LATER = 10_000;

function memory(saved?: unknown) {
	const items = new Map<string, string>();
	if (saved !== undefined) items.set(STORAGE_KEY, JSON.stringify(saved));
	return {
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => void items.set(key, value),
		removeItem: (key: string) => void items.delete(key),
	};
}

/** h01 is already liked by the partner: one like makes a match. */
async function matched(store = memory()) {
	const source = new DemoSource(store);
	await source.vote("h01", "like", "v1");
	return source;
}

const texts = async (source: DemoSource) =>
	(await source.messages("h01")).map((m) => m.text);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("keeps a message once, and refuses blank or over-long ones", async () => {
	const source = await matched();
	await source.send("h01", "  two\nlines  ", "m1");
	await source.send("h01", "two\nlines", "m1");
	const blank = ["", "  \n ", "\u200B \u200B"];
	for (const [i, text] of [...blank, "x".repeat(1001)].entries())
		await expect(source.send("h01", text, `bad${i}`)).rejects.toThrow();
	await source.send("h01", "x".repeat(1000), "m2");
	// Invisible joiners hold an emoji together: it is not blank, and stays whole.
	const family = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}";
	await source.send("h01", family, "m3");
	expect(await texts(source)).toEqual([
		"two\nlines",
		"x".repeat(1000),
		family,
	]);
});

it("asks for a viewing once, and the partner answers after a reload", async () => {
	const store = memory();
	const source = await matched(store);
	await source.requestViewing("h01", "a");
	await source.requestViewing("h01", "b");
	vi.clearAllTimers();
	const again = new DemoSource(store);
	vi.advanceTimersByTime(LATER);
	expect((await again.messages("h01")).map((m) => m.from)).toEqual([
		"me",
		"partner",
	]);
	expect(await again.matches()).toMatchObject([
		{ viewingRequested: true, unread: 1 },
	]);
	await again.read("h01", "r");
	expect(await again.matches()).toMatchObject([{ unread: 0 }]);
});

it("makes an undone match read only, with its number and messages on return", async () => {
	const source = await matched();
	await source.send("h01", "What about the terrace?", "m1");
	await source.undo("u");
	vi.advanceTimersByTime(LATER);
	expect(await source.conversations()).toMatchObject([
		{ inCommon: false, number: 1 },
	]);
	expect(await texts(source)).toHaveLength(1);
	await expect(source.send("h01", "hello", "m2")).rejects.toThrow();
	await source.vote("h01", "like", "v2");
	expect(await source.matches()).toMatchObject([
		{ inCommon: true, number: 1 },
	]);
	vi.advanceTimersByTime(LATER);
	expect(await texts(source)).toHaveLength(2);
});

it("forgets a silent conversation but never reuses its number", async () => {
	const source = await matched();
	await source.undo("u");
	expect(await source.conversations()).toEqual([]);
	await source.vote("h03", "like", "v2");
	vi.advanceTimersByTime(LATER);
	expect(await source.matches()).toMatchObject([{ number: 2 }]);
});

it("lets the partner open some conversations, after the match screen", async () => {
	const source = await matched();
	vi.advanceTimersByTime(LATER);
	expect(await texts(source)).toEqual([]);
	await source.acknowledge("h01", "a");
	vi.advanceTimersByTime(LATER);
	expect(await source.matches()).toMatchObject([
		{ unread: 1, opened: false, last: { from: "partner" } },
	]);
});

it("numbers the matches of an older save in the order they were made", async () => {
	const vote = (id: string) => ({ id, choice: "like", boosted: false });
	const source = new DemoSource(
		memory({
			votes: [vote("h01"), vote("h09")],
			reactions: [],
			sent: ["h09"],
			matched: ["h01", "h09"],
			announced: ["h01", "h09"],
			messages: [],
			keys: ["a", "b"],
		}),
	);
	expect(await source.matches()).toMatchObject([
		{ id: "h09", number: 2, announced: true },
		{ id: "h01", number: 1, announced: true },
	]);
});

it("leaves out what is wrong in a damaged save and keeps the rest", async () => {
	const source = new DemoSource(
		memory({
			votes: [null, 7, { id: "nope" }, { id: "h01", choice: "like" }],
			reactions: "no",
			sent: [{}],
			matched: ["ghost", 3],
			announced: {},
			threads: [null, { id: "ghost", born: 1 }],
			messages: [{ id: "x", matchId: "h01", from: "me", text: 5 }],
			keys: [null],
			name: "   ",
		}),
	);
	expect((await source.me()).name).toBe("Luca");
	expect(await source.conversations()).toEqual([]);
	expect((await source.deck()).cards).toHaveLength(DEMO_HOMES.length);
});

it("speaks of bathrooms only when the listing does", () => {
	const home = { ...DEMO_HOMES[0]!, bathrooms: undefined };
	const asked = {
		id: "m",
		matchId: home.id,
		from: "me" as const,
		text: "How many bathrooms?",
		sentAt: 0,
	};
	expect(replyTo(home, asked, new Set())).not.toMatch(/bath/i);
});

it("knows the other ways of asking to see a home", () => {
	const home = DEMO_HOMES[1]!;
	const reply = (text: string, id = "m") =>
		replyTo(
			home,
			{ id, matchId: home.id, from: "me", text, sentAt: 0 },
			new Set(),
		);
	const asked = reply("", "viewing:h");
	for (const text of [
		"Shall we go and see it?",
		"Can we visit on Saturday?",
		"Shall I book an appointment?",
		"Let's go see!",
		"I'd love to see this one",
		"When can we see the place?",
	])
		expect(reply(text), text).toBe(asked);
	for (const text of [
		"I see it's far from work",
		"Do you see yourself there?",
		"Is there parking for visitors?",
	])
		expect(reply(text), text).not.toBe(asked);
});
