// Whom a captain acts for. A person who makes one is its owner. Agents may make one too: it then acts for the person
// who made their session, read from the roles the server keeps, never from what the agents say.

import {
	type Caller,
	type Ctx,
	forbidden,
	NO_THING,
	type PersonId,
	type PiRoamPrincipal,
	ShareList,
} from "@earendil-works/pi-roam/v1";

/** The owner of a captain made by `caller`; `null` when no person is behind it. Refused for agents with no single one. */
export async function ownerFor(caller: Caller, ctx: Ctx<PiRoamPrincipal>): Promise<PersonId | null> {
	if (caller.kind === "person") return caller.person;
	if (caller.kind !== "agent") return null;
	const share = await ctx.get(ShareList, { workspace: caller.session, thing: NO_THING });
	const watch = await share.list.watch(ctx);
	await watch.stop();
	// A session's maker is Admin of it by a row of its own there; made by agents, it has none.
	const people = watch.value.rows.flatMap(({ party, role, rowHere }) =>
		party.kind === "person" && rowHere && role === "admin" ? [party.person] : [],
	);
	const [owner] = people;
	if (owner === undefined || people.length > 1)
		throw forbidden(
			"captains: a captain acts for one person, and your session has no single one: ask a person to make it",
		);
	return owner;
}
