import crypto from "node:crypto";
import type Database from "better-sqlite3";
import {
	normalizeEmail,
	type Identity,
	type Invite,
	type Member,
} from "../../../../core/domain/member.js";
import { toInvite, toInviteRecord } from "../shared/invite-row.js";
import { toMember } from "../shared/member-row.js";
import type { TableDefinition } from "./migrate.js";
import { writeMember } from "./member.js";

/** Invites table. Pending allowlist rows consumed on a member's first login. */
export const inviteTable: TableDefinition = {
	table: "invites",
	dependsOn: [],
	createTable: `
CREATE TABLE invites (
	email TEXT PRIMARY KEY,
	role TEXT NOT NULL,
	created_at TEXT NOT NULL
);`,
};

/** Member identities table. Binds an external subject to a member. */
export const memberIdentityTable: TableDefinition = {
	table: "member_identities",
	dependsOn: ["members"],
	createTable: `
CREATE TABLE member_identities (
	subject TEXT PRIMARY KEY,
	member_id TEXT NOT NULL UNIQUE REFERENCES members(id),
	email TEXT NOT NULL
);`,
};

/** Saves or updates a pending invitation. */
export async function saveInvite(
	database: Database.Database,
	invite: Invite,
): Promise<void> {
	const record = toInviteRecord(invite);
	database
		.prepare(
			`INSERT INTO invites (email, role, created_at) VALUES (?, ?, ?)
			ON CONFLICT(email) DO UPDATE SET role = excluded.role, created_at = excluded.created_at`,
		)
		.run(record.email, record.role, record.created_at);
}

/** Lists pending invitations by email. */
export async function listInvites(
	database: Database.Database,
): Promise<Invite[]> {
	const records: unknown[] = database
		.prepare("SELECT * FROM invites ORDER BY email")
		.all();
	return records.map((record) => toInvite(record));
}

/** Resolves an external identity to a member, consuming an invite on first login. */
export async function resolveMemberIdentity(
	database: Database.Database,
	identity: Identity,
	createdAt: string,
): Promise<Member | null> {
	const resolve = database.transaction((): Member | null => {
		const existing: unknown = database
			.prepare(
				`SELECT m.* FROM member_identities i
				JOIN members m ON m.id = i.member_id
				WHERE i.subject = ?`,
			)
			.get(identity.subject);
		if (existing !== undefined) return toMember(existing);
		const email = normalizeEmail(identity.email);
		if (email === null) return null;
		const bound: unknown = database
			.prepare(
				"SELECT 1 AS bound FROM member_identities WHERE lower(email) = ?",
			)
			.get(email);
		if (bound !== undefined) return null;
		const inviteRecord: unknown = database
			.prepare("SELECT * FROM invites WHERE email = ?")
			.get(email);
		if (inviteRecord === undefined) return null;
		const invite = toInvite(inviteRecord);
		database.prepare("DELETE FROM invites WHERE email = ?").run(email);
		const member: Member = {
			id: crypto.randomUUID(),
			name: identity.name ?? email,
			role: invite.role,
			createdAt,
		};
		writeMember(database, member);
		database
			.prepare(
				"INSERT INTO member_identities (subject, member_id, email) VALUES (?, ?, ?)",
			)
			.run(identity.subject, member.id, email);
		return member;
	});
	return resolve();
}
