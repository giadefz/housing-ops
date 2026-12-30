import type {
	AuthPort,
	MembersPort,
} from "../../core/ports/application.port.js";
import {
	inviteMember,
	listMemberDirectory,
	resolveIdentity,
} from "../../core/services/member.service.js";
import { withStore } from "../store.js";
import type { Wiring } from "../types.js";

/** Members and pending invites. */
export function membersModule(wiring: Wiring): MembersPort {
	const { root, storeFactory, clock } = wiring;
	return {
		listMembers: () =>
			withStore(storeFactory, root, (store) =>
				listMemberDirectory({ store }),
			),
		inviteMember: (input) =>
			withStore(storeFactory, root, (store) =>
				inviteMember({ store, clock, input }),
			),
	};
}

/** Identity resolution for the auth seam. */
export function authModule(wiring: Wiring): AuthPort {
	const { root, storeFactory, clock } = wiring;
	return {
		resolveIdentity: (identity) =>
			withStore(storeFactory, root, (store) =>
				resolveIdentity({ store, clock, identity }),
			),
	};
}
