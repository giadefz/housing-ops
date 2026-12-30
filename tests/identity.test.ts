import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	closeStore,
	createSqliteStore,
	openStore,
} from "../src/adapters/secondary/storage/sqlite/store.js";

let cleanups: Array<() => void> = [];
afterEach(() => {
	for (const cleanup of cleanups) cleanup();
	cleanups = [];
});

function testStore() {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "housing-ops-"));
	const database = openStore(path.join(root, "housing.db"));
	cleanups.push(() => {
		closeStore(database);
		fs.rmSync(root, { recursive: true, force: true });
	});
	return createSqliteStore(database);
}

describe("member identities and invites", () => {
	it("binds an invite to a subject on first login and keeps the binding", async () => {
		const store = testStore();
		await store.saveInvite({
			email: "bob@example.com",
			role: "member",
			createdAt: "2026-10-04T00:00:00.000Z",
		});
		expect(await store.listInvites()).toHaveLength(1);
		const member = await store.resolveMemberIdentity(
			{
				subject: "sub-bob",
				email: " Bob@Example.com ",
				name: "Bob",
			},
			"2026-10-05T00:00:00.000Z",
		);
		expect(member).toMatchObject({ name: "Bob", role: "member" });
		expect(await store.listInvites()).toEqual([]);
		const again = await store.resolveMemberIdentity(
			{ subject: "sub-bob", email: "other@example.com" },
			"2026-10-06T00:00:00.000Z",
		);
		expect(again?.id).toBe(member?.id);
		const members = await store.listMembers();
		expect(members.map((entry) => entry.id)).toContain(member?.id);
	});

	it("rejects identities without a matching invite", async () => {
		const store = testStore();
		expect(
			await store.resolveMemberIdentity(
				{ subject: "sub-unknown", email: "unknown@example.com" },
				"2026-10-05T00:00:00.000Z",
			),
		).toBeNull();
		expect(
			await store.resolveMemberIdentity(
				{ subject: "sub-no-email" },
				"2026-10-05T00:00:00.000Z",
			),
		).toBeNull();
	});

	it("updates an existing invite's role", async () => {
		const store = testStore();
		await store.saveInvite({
			email: "admin@example.com",
			role: "member",
			createdAt: "2026-10-04T00:00:00.000Z",
		});
		await store.saveInvite({
			email: "admin@example.com",
			role: "admin",
			createdAt: "2026-10-04T00:00:00.000Z",
		});
		const member = await store.resolveMemberIdentity(
			{ subject: "sub-admin", email: "admin@example.com" },
			"2026-10-05T00:00:00.000Z",
		);
		expect(member?.role).toBe("admin");
	});

	it("does not bind a second subject to an already-bound email", async () => {
		const store = testStore();
		await store.saveInvite({
			email: "bob@example.com",
			role: "member",
			createdAt: "2026-10-04T00:00:00.000Z",
		});
		const first = await store.resolveMemberIdentity(
			{ subject: "sub-1", email: "bob@example.com" },
			"2026-10-05T00:00:00.000Z",
		);
		await store.saveInvite({
			email: "bob@example.com",
			role: "member",
			createdAt: "2026-10-06T00:00:00.000Z",
		});
		expect(
			await store.resolveMemberIdentity(
				{ subject: "sub-2", email: "bob@example.com" },
				"2026-10-07T00:00:00.000Z",
			),
		).toBeNull();
		expect(first).not.toBeNull();
		expect(await store.listInvites()).toHaveLength(1);
	});
});
