import type { Client } from "pg";
import {
	ProfileSchema,
	type Profile,
} from "../../../../core/schemas/profile.js";
import { CorruptRecordError, requireJson } from "../shared/record.js";
import { one } from "./batch.js";
import type { TableDefinition } from "./migrate.js";

/** Member profiles table. One profile per member, the admin included. */
export const memberProfileTable: TableDefinition = {
	table: "member_profiles",
	dependsOn: ["members"],
	statements: [
		`CREATE TABLE IF NOT EXISTS member_profiles (
	member_id TEXT PRIMARY KEY REFERENCES members(id),
	profile TEXT NOT NULL
)`,
	],
};

/** Reads a member's profile, or null when they have none. */
export async function readMemberProfile(
	client: Client,
	memberId: string,
): Promise<Profile | null> {
	const row = await one(
		client,
		"SELECT profile FROM member_profiles WHERE member_id = $1",
		[memberId],
	);
	if (row === undefined || typeof row.profile !== "string") return null;
	const document = requireJson<unknown>(
		"member_profiles",
		memberId,
		"profile",
		row.profile,
	);
	const parsed = ProfileSchema.safeParse(document);
	if (!parsed.success)
		throw new CorruptRecordError(
			"member_profiles",
			memberId,
			parsed.error.message,
		);
	return parsed.data;
}

/** Writes a member's profile, replacing the previous one. */
export async function writeMemberProfile(
	client: Client,
	memberId: string,
	profile: Profile,
): Promise<void> {
	await client.query(
		`INSERT INTO member_profiles (member_id, profile) VALUES ($1, $2)
		ON CONFLICT (member_id) DO UPDATE SET profile = EXCLUDED.profile`,
		[memberId, JSON.stringify(profile)],
	);
}
