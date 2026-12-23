// What an automation may do, asked anew before each run: exactly what its owner may do then, a person or a captain.

import {
	type Ctx,
	idOf,
	type PersonId,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { callerKey, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import type { AutomationHost } from "./contract.server.ts";
import type { Act, Note, Owner } from "./contract.ts";

type Root = Ctx<PiRoamPrincipal>;

/** Its owner may not, or there is nobody to do it to: it pauses, saying `note`. */
export class NotAllowed extends Error {
	override readonly name = "NotAllowed";
	readonly note: Note;
	constructor(note: Note, message: string) {
		super(message);
		this.note = note;
	}
}

export const asPerson = (person: PersonId): PiRoamPrincipal => ({ kind: "person", person, name: "" });

async function live(workspace: WorkspaceId, root: Root): Promise<boolean> {
	const [row] = await (await root.get(Things, {})).archivedOf({ workspaces: [workspace] }, root);
	return row !== undefined && !row.archived;
}

/** Whether a person may write to the agents of `session`, as their own composer would ask. */
async function maySend(person: PersonId, session: SessionId, root: Root): Promise<boolean> {
	const { list } = await root.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
	const row = (await until(list, () => true, root)).rows[0];
	if (row === undefined) return false;
	const answer = await (await root.get(Things, {})).answerOf(
		{ workspace: session, thing: idOf(AgentKind, row)!, callerKey: callerKey(asPerson(person)) },
		root,
	);
	return answer?.ticks.includes("send") === true;
}

/** The session a message goes to, once `owner`, whose automation lives in `place`, may write there. */
export async function receiver(
	{ owner, place, to, host }: { owner: Owner; place: WorkspaceId; to: WorkspaceId; host: AutomationHost | undefined },
	root: Root,
): Promise<SessionId> {
	if (!(await live(to, root))) throw new NotAllowed("gone", "whom it writes to is archived or gone");
	const there = (await host?.captainAt(to, root)) ?? null;
	const session = there?.captain ?? (to as SessionId);
	if (owner.kind === "captain") {
		if (session !== owner.session && (await host?.inCrew(place, session, root)) !== true)
			throw new NotAllowed("access", "a captain's automation writes to that captain or its crew alone");
		return session;
	}
	if (!(await maySend(owner.person, session, root)))
		throw new NotAllowed("access", "its owner may not write to that session");
	return session;
}

/** Refuses what `owner` may not do from `place`, a captain that is no longer there included. */
export async function check(
	{
		owner,
		place,
		act,
		host,
	}: {
		owner: Owner;
		place: WorkspaceId;
		act: Act;
		host: AutomationHost | undefined;
	},
	root: Root,
): Promise<void> {
	if (!(await live(place, root))) throw new NotAllowed("archived", "its place is archived");
	if (owner.kind === "captain" && (await host?.captainAt(place, root))?.captain !== owner.session)
		throw new NotAllowed("access", "it is not with its captain");
	if (act.kind === "message") {
		await receiver({ owner, place, to: act.to, host }, root);
		return;
	}
	if (owner.kind === "captain") return;
	const answer = await (await root.get(Things, {})).answerOf(
		{ workspace: place, thing: place, callerKey: callerKey(asPerson(owner.person)) },
		root,
	);
	// The make itself asks again, for the kind too.
	if (answer?.ticks.includes("make") !== true) throw new NotAllowed("access", "its owner may not open sessions there");
}
