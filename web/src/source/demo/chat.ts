import type { Home, Message } from "../../model/types";
import { answers, delayFor, opening, opensFirst, replyTo } from "./sofia";
import type { Saved } from "./store";

export function messagesOf(saved: Saved, matchId: string): Message[] {
	return saved.messages.filter((m) => m.matchId === matchId);
}

/** Adds a message, unless one with that id is already there. */
export function post(
	saved: Saved,
	matchId: string,
	id: string,
	from: Message["from"],
	text: string,
): void {
	if (saved.messages.some((m) => m.id === id)) return;
	saved.messages.push({ id, matchId, from, text, sentAt: Date.now() });
}

export interface Task {
	name: string;
	delay: number;
	act: () => void;
}

/**
 * What Sofia still has to write. It is read from the messages themselves, so it
 * survives a reload, and at most one reply ever answers a message.
 */
export function sofiaTasks(saved: Saved, homes: readonly Home[]): Task[] {
	return saved.matched.flatMap((id): Task[] => {
		const home = homes.find((h) => h.id === id)!;
		const messages = messagesOf(saved, id);
		const ids = new Set(messages.map((m) => m.id));
		const asked = messages.find(
			(m) => m.from === "me" && !ids.has(`s:${m.id}`) && answers(m),
		);
		if (asked) {
			const said = new Set(messages.map((m) => m.text));
			const text = () => replyTo(home, asked, said);
			return [
				{
					name: `say:${asked.id}`,
					delay: delayFor(asked.text),
					act: () =>
						post(saved, id, `s:${asked.id}`, "partner", text()),
				},
			];
		}
		const greets = saved.threads.some((t) => t.id === id && t.greet);
		if (messages.length || !greets || !opensFirst(id)) return [];
		return [
			{
				name: `open:${id}`,
				// A few seconds after the match screen.
				delay: delayFor(id) + 1000,
				act: () =>
					post(saved, id, `s:open:${id}`, "partner", opening(home)),
			},
		];
	});
}
