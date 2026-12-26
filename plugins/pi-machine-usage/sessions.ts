// How many sessions work on a machine now, of those who asks sees: asked as them, so nobody learns of another's.
import {
	attention,
	type Ctx,
	type PiRoamPrincipal,
	SelectionList,
	type SessionId,
	sessionOf,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { usagePlugin } from "./plugin.ts";

export const Working = usagePlugin.selection("working", {
	kinds: [SessionWorkspace],
	depth: "everything",
	where: attention("working"),
	sort: [],
});

/** One page of them: more at work at once than any Pi has. */
export async function workingOn(
	workspace: WorkspaceId,
	machine: MachineId,
	ctx: Ctx<PiRoamPrincipal>,
	principal: PiRoamPrincipal,
): Promise<number> {
	const list = await ctx.get(SelectionList, {
		screen: usagePlugin.id("count"),
		selection: Working.name,
		workspace,
	});
	const watch = await list.list.watch(ctx);
	const { rows } = watch.value;
	await watch.stop();
	list.release();
	const there = await Promise.all(
		rows.map(({ row }) => worksOn(sessionOf(row as WorkspaceId), machine, ctx, principal).catch(() => false)),
	);
	ctx.abortSignal?.throwIfAborted();
	return there.filter(Boolean).length;
}

async function worksOn(session: SessionId, machine: MachineId, ctx: Ctx<PiRoamPrincipal>, principal: PiRoamPrincipal) {
	const access = await ctx.get(SessionAccess, { session, callerKey: callerKey(principal) });
	try {
		const answer = await until(access.answer, (value) => value !== undefined, ctx);
		if (answer === null) return false;
		const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: answer.agentThing });
		try {
			return agent.location.value?.machine === machine;
		} finally {
			agent.release();
		}
	} finally {
		access.release();
	}
}
