import type Database from "better-sqlite3";
import type { Member } from "../../../../core/domain/member.js";
import { toMember, toMemberRecord } from "../shared/member-row.js";
import type { TableDefinition } from "./migrate.js";

/** Members table. People attached to the instance, one row per person. */
export const memberTable: TableDefinition = {
	table: "members",
	dependsOn: [],
	createTable: `
CREATE TABLE members (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	role TEXT NOT NULL,
	created_at TEXT NOT NULL
);`,
};

/** Inserts a member, or updates its name and role. */
export function writeMember(database: Database.Database, member: Member): void {
	const record = toMemberRecord(member);
	database
		.prepare(
			`INSERT INTO members (id, name, role, created_at)
			VALUES (?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET name = excluded.name, role = excluded.role`,
		)
		.run(record.id, record.name, record.role, record.created_at);
}

/** Inserts a member, or updates its name and role. */
export async function saveMember(
	database: Database.Database,
	member: Member,
): Promise<void> {
	writeMember(database, member);
}

/** Finds a member by id. Null when unknown. */
export function findMember(
	database: Database.Database,
	id: string,
): Member | null {
	const record: unknown = database
		.prepare("SELECT * FROM members WHERE id = ?")
		.get(id);
	return record === undefined ? null : toMember(record);
}

/** Lists every member in creation order. */
export function listMembers(database: Database.Database): Member[] {
	const records: unknown[] = database
		.prepare("SELECT * FROM members ORDER BY created_at, id")
		.all();
	return records.map((record) => toMember(record));
}
