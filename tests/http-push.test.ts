import fs from "node:fs";
import type { Server } from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { devHeaderAuthenticator } from "../src/adapters/primary/http/auth.js";
import {
	createPush,
	type Push,
	type PushNote,
	type PushOutcome,
} from "../src/adapters/primary/http/push.js";
import { createHttpServer } from "../src/adapters/primary/http/server.js";
import type { ApplicationPort } from "../src/core/ports/application.port.js";

const device = (name: string) => ({
	endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
	keys: { p256dh: "p".repeat(87), auth: "a".repeat(22) },
});
const SOON = "2999-01-01T00:00:00.000Z";
const LATER = "2999-01-02T00:00:00.000Z";

let root: string;
let server: Server;
let base: string;
let push: Push;
let sent: { to: string; note: PushNote }[];
let answers: Record<string, PushOutcome>;
let feed: { id: string; addedAt: string }[];
let likes: Record<string, string[]>;

function fakeApp(): ApplicationPort {
	const members = ["anna", "ben"].map((id) => ({ id, name: id }));
	return {
		listMembers: async () => ({ members, invites: [] }),
		listQueue: async () => ({ offers: feed, total: feed.length }),
		getOffer: async ({ offerId }: { offerId: string }) => ({
			feed: feed.find(({ id }) => id === offerId),
		}),
		listMatches: async ({ memberId }: { memberId: string }) => ({
			matches: (likes[memberId] ?? []).flatMap((id) => {
				const likedBy = members
					.filter(
						(other) =>
							other.id !== memberId &&
							likes[other.id]?.includes(id),
					)
					.map(({ id: other, name }) => ({ memberId: other, name }));
				return likedBy.length === 0
					? []
					: [{ offer: { id, addressShort: "Dublin 8" }, likedBy }];
			}),
		}),
		interact: async (command: { memberId: string; offerId: string }) => {
			(likes[command.memberId] ??= []).push(command.offerId);
			return {};
		},
	} as unknown as ApplicationPort;
}

function open(): Push {
	return createPush({
		app: fakeApp(),
		file: path.join(root, "data", "push.json"),
		publicUrl: "http://localhost:3000",
		log: () => {},
		send: async ({ endpoint }, note) => {
			const to = endpoint.split("/").at(-1)!;
			sent.push({ to, note });
			return answers[to] ?? "sent";
		},
	});
}

const call = (member: string, method: string, body?: object) =>
	fetch(`${base}/me/push`, {
		method,
		headers: {
			"content-type": "application/json",
			"x-housing-ops-member": member,
			"x-housing-ops-role": "member",
		},
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});

beforeEach(async () => {
	root = fs.mkdtempSync(path.join(os.tmpdir(), "housing-ops-push-"));
	sent = [];
	answers = {};
	feed = [{ id: "old", addedAt: "2020-01-01T00:00:00.000Z" }];
	likes = { anna: ["seen"], ben: ["seen"] };
	push = open();
	server = createHttpServer(push.app, {
		auth: devHeaderAuthenticator,
		routes: push.routes,
	});
	await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
	const address = server.address();
	if (address === null || typeof address === "string") throw new Error();
	base = `http://127.0.0.1:${address.port}`;
});

afterEach(async () => {
	await new Promise((done) => server.close(done));
	fs.rmSync(root, { recursive: true, force: true });
});

it("tells of new homes once, when no more are coming in", async () => {
	await call("anna", "POST", device("phone"));
	await push.tick();
	feed.unshift({ id: "a", addedAt: SOON });
	await push.tick();
	feed.unshift({ id: "b", addedAt: SOON });
	await push.tick();
	expect(sent).toEqual([]);
	await push.tick();
	expect(sent.map(({ note }) => note.title)).toEqual(["2 new homes"]);
	// Voted ones leave the queue, the rest of the same scan is not news.
	feed.shift();
	await push.tick();
	await push.tick();
	expect(sent).toHaveLength(1);
	feed.unshift({ id: "c", addedAt: LATER });
	await push.tick();
	await push.tick();
	expect(sent.at(-1)?.note.title).toBe("A new home");
});

it("tells the others of a match, not who has just made it", async () => {
	await call("anna", "POST", device("anna-phone"));
	await call("ben", "POST", device("ben-phone"));
	likes["anna"]!.push("home");
	await push.app.interact({
		memberId: "ben",
		offerId: "home",
	} as Parameters<ApplicationPort["interact"]>[0]);
	await push.tick();
	expect(sent).toEqual([
		{
			to: "anna-phone",
			note: {
				title: "It's a match!",
				body: "You and ben both like Dublin 8.",
				tag: "match home",
			},
		},
	]);
});

it("stops for a device switched off, gone, or passed to somebody else", async () => {
	await call("anna", "POST", device("shared"));
	await call("ben", "POST", device("shared"));
	await call("ben", "POST", device("off"));
	await call("ben", "DELETE", { endpoint: device("off").endpoint });
	answers["shared"] = "gone";
	for (const id of ["one", "two"]) {
		likes["anna"]!.push(id);
		likes["ben"]!.push(id);
		await push.tick();
	}
	expect(sent.map(({ to }) => to)).toEqual(["shared"]);
});

it("tries again after a lost network, but not for a device switched off", async () => {
	await call("anna", "POST", device("phone"));
	await call("anna", "POST", device("off"));
	answers = { phone: "later", off: "later" };
	likes["anna"]!.push("home");
	likes["ben"]!.push("home");
	await push.tick();
	await call("anna", "DELETE", { endpoint: device("off").endpoint });
	answers = {};
	await push.tick();
	await push.tick();
	expect(sent.map(({ to }) => to)).toEqual(["phone", "off", "phone"]);
});

it("goes on after a file that could not be written once", async () => {
	await call("anna", "POST", device("dead"));
	await call("anna", "POST", device("phone"));
	answers = { dead: "gone" };
	const aside = path.join(root, "data", "push.json.new");
	const both = (id: string) => {
		likes["anna"]!.push(id);
		likes["ben"]!.push(id);
	};
	fs.mkdirSync(aside);
	both("one");
	// The first round cannot save the match, the second the device that has gone.
	await push.tick().catch(() => {});
	await push.tick().catch(() => {});
	fs.rmdirSync(aside);
	both("two");
	await push.tick();
	expect(sent.at(-1)).toMatchObject({
		to: "phone",
		note: { tag: "match two" },
	});
});

it("keeps only the latest of the notes that wait with the same tag", async () => {
	await call("anna", "POST", device("phone"));
	answers = { phone: "later" };
	for (const [id, addedAt] of [
		["a", SOON],
		["b", LATER],
	] as const) {
		feed.unshift({ id, addedAt });
		await push.tick();
		await push.tick();
	}
	sent = [];
	answers = {};
	await push.tick();
	expect(sent).toHaveLength(1);
});

it("says which devices are mine, so a phone passed on is switched off", async () => {
	await call("anna", "POST", device("phone"));
	const mine = async (member: string) =>
		(await (await call(member, "GET")).json()).data.devices;
	expect(await mine("anna")).toEqual([device("phone").endpoint]);
	expect(await mine("ben")).toEqual([]);
});

it("remembers devices and keys after a restart", async () => {
	const key = await (await call("anna", "GET")).json();
	await call("anna", "POST", device("phone"));
	push = open();
	likes["anna"]!.push("home");
	likes["ben"]!.push("home");
	await push.tick();
	expect(sent).toHaveLength(1);
	const kept = JSON.parse(
		fs.readFileSync(path.join(root, "data", "push.json"), "utf8"),
	);
	expect(key.data.publicKey).toBe(kept.publicKey);
});

it("posts only to the browsers' push services", async () => {
	for (const endpoint of [
		"http://fcm.googleapis.com/x",
		"https://127.0.0.1/x",
		"https://fcm.googleapis.com.example.com/x",
		"https://fcm.googleapis.com:8443/x",
	]) {
		const answer = await call("anna", "POST", {
			...device("x"),
			endpoint,
		});
		expect(answer.status).toBe(400);
	}
});
