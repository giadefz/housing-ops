import type { Client } from "pg";
import type { Member } from "../../../../core/domain/member.js";
import { toMember, toMemberRecord } from "../shared/member-row.js";
import { one, rows } from "./batch.js";
import type { TableDefinition } from "./migrate.js";

/** Members table. People attached to the instance, one row per person. */
export const memberTable: TableDefinition = {
	table: "members",
	dependsOn: [],
	statements: [
		`CREATE TABLE IF NOT EXISTS members (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	role TEXT NOT NULL,
	created_at TEXT NOT NULL
)`,
	],
};

/** Inserts a member, or updates its name and role. */
export async function writeMember(
	client: Client,
	member: Member,
): Promise<void> {
	const record = toMemberRecord(member);
	await client.query(
		`INSERT INTO members (id, name, role, created_at)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role`,
		[record.id, record.name, record.role, record.created_at],
	);
}

/** Inserts a member, or updates its name and role. */
export async function saveMember(
	client: Client,
	member: Member,
): Promise<void> {
	return writeMember(client, member);
}

/** Finds a member by id. Null when unknown. */
export async function findMember(
	client: Client,
	id: string,
): Promise<Member | null> {
	const record = await one(client, "SELECT * FROM members WHERE id = $1", [
		id,
	]);
	return record === undefined ? null : toMember(record);
}

/** Lists every member in creation order. */
export async function listMembers(client: Client): Promise<Member[]> {
	const records = await rows(
		client,
		"SELECT * FROM members ORDER BY created_at, id",
	);
	return records.map((record) => toMember(record));
}
