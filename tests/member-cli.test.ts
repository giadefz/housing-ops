import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Result } from "../src/adapters/primary/shared/result.js";
import { runCli } from "../src/adapters/primary/cli/run.js";
import { createApplication } from "../src/bundled.js";
import type { Invite, Member } from "../src/core/domain/member.js";
import type { InitInput } from "../src/core/schemas/init.js";

const bootstrap: InitInput = {
	instance: {
		version: 1,
		name: "Home",
		country: "ie",
		market: "rent",
		interfaces: ["cli"],
	},
	profile: {
		market: "rent",
		country: "ie",
		budget: { max: 2200, currency: "EUR" },
		areas: ["Dublin 8"],
		gate: true,
		recheckHours: 48,
	},
	config: {
		pipeline: { version: 1, filters: [] },
		providers: { version: 1, providers: [] },
		publishers: { version: 1, publishers: [] },
	},
};

let roots: string[] = [];
afterEach(() => {
	for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
	roots = [];
});

async function run<T>(root: string, ...argv: string[]): Promise<Result<T>> {
	const app = await createApplication(root, "cli");
	const chunks: string[] = [];
	const write = vi
		.spyOn(process.stdout, "write")
		.mockImplementation((chunk): boolean => {
			chunks.push(String(chunk));
			return true;
		});
	try {
		await runCli(app, ["node", "housing-ops", ...argv]);
	} finally {
		write.mockRestore();
	}
	return JSON.parse(chunks.join("")) as Result<T>;
}

describe("member CLI", () => {
	it("invites an email and lists pending invites", async () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), "housing-ops-"));
		roots.push(root);
		const initial = await createApplication(root, "cli");
		await initial.init({ input: bootstrap, force: false });
		const invite = await run<Invite>(
			root,
			"member",
			"invite",
			"Bob@Example.com",
			"--role",
			"admin",
		);
		expect(invite).toMatchObject({
			ok: true,
			data: {
				email: "bob@example.com",
				role: "admin",
			},
		});
		const listed = await run<{ members: Member[]; invites: Invite[] }>(
			root,
			"member",
			"list",
		);
		expect(listed.ok).toBe(true);
		if (listed.ok) {
			expect(listed.data.members.map((member) => member.id)).toEqual([
				"local",
			]);
			expect(listed.data.invites).toEqual([
				expect.objectContaining({
					email: "bob@example.com",
					role: "admin",
				}),
			]);
		}
		const invalid = await run(root, "member", "invite", "not-an-email");
		expect(invalid).toMatchObject({
			ok: false,
			error: {
				code: "VALIDATION",
				message: "validation failed",
				details: [{ path: "email", message: expect.any(String) }],
			},
		});
	});
});
