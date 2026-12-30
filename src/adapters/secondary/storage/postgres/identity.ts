import crypto from "node:crypto";
import type { Client } from "pg";
import {
	normalizeEmail,
	type Identity,
	type Invite,
	type Member,
} from "../../../../core/domain/member.js";
import { toInvite, toInviteRecord } from "../shared/invite-row.js";
import { toMember } from "../shared/member-row.js";
import { one, rows } from "./batch.js";
import type { TableDefinition } from "./migrate.js";
import { writeMember } from "./member.js";
import { inTransaction } from "./offer.js";

/** Invites table. Pending allowlist rows consumed on a member's first login. */
export const inviteTable: TableDefinition = {
	table: "invites",
	dependsOn: [],
	statements: [
		`CREATE TABLE IF NOT EXISTS invites (
	email TEXT PRIMARY KEY,
	role TEXT NOT NULL,
	created_at TEXT NOT NULL
)`,
	],
};

/** Member identities table. Binds an external subject to a member. */
export const memberIdentityTable: TableDefinition = {
	table: "member_identities",
	dependsOn: ["members"],
	statements: [
		`CREATE TABLE IF NOT EXISTS member_identities (
	subject TEXT PRIMARY KEY,
	member_id TEXT NOT NULL UNIQUE REFERENCES members(id),
	email TEXT NOT NULL
)`,
	],
};

/** Saves or updates a pending invitation. */
export async function saveInvite(
	client: Client,
	invite: Invite,
): Promise<void> {
	const record = toInviteRecord(invite);
	await client.query(
		`INSERT INTO invites (email, role, created_at) VALUES ($1, $2, $3)
		ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role, created_at = EXCLUDED.created_at`,
		[record.email, record.role, record.created_at],
	);
}

/** Lists pending invitations by email. */
export async function listInvites(client: Client): Promise<Invite[]> {
	const records = await rows(client, "SELECT * FROM invites ORDER BY email");
	return records.map((record) => toInvite(record));
}

/** Resolves an external identity to a member, consuming an invite on first login. */
export async function resolveMemberIdentity(
	client: Client,
	identity: Identity,
	createdAt: string,
): Promise<Member | null> {
	return inTransaction(client, async () => {
		const existing = await one(
			client,
			`SELECT m.* FROM member_identities i
			JOIN members m ON m.id = i.member_id
			WHERE i.subject = $1`,
			[identity.subject],
		);
		if (existing !== undefined) return toMember(existing);
		const email = normalizeEmail(identity.email);
		if (email === null) return null;
		const bound = await one(
			client,
			"SELECT 1 AS bound FROM member_identities WHERE lower(email) = $1",
			[email],
		);
		if (bound !== undefined) return null;
		const inviteRecord = await one(
			client,
			"DELETE FROM invites WHERE email = $1 RETURNING *",
			[email],
		);
		if (inviteRecord === undefined) return null;
		const invite = toInvite(inviteRecord);
		const member: Member = {
			id: crypto.randomUUID(),
			name: identity.name ?? email,
			role: invite.role,
			createdAt,
		};
		await writeMember(client, member);
		await client.query(
			"INSERT INTO member_identities (subject, member_id, email) VALUES ($1, $2, $3)",
			[identity.subject, member.id, email],
		);
		return member;
	});
}
