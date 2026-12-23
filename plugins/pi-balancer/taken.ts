// The sessions that take a place on each machine now: one working or waiting for an answer, wherever it came from, and
// one being opened. One that reported and ended its turn takes none, released or not; if it is given more work it
// counts again, over the limit if need be. Captains and architects take none.

import {
	attention,
	type Ctx,
	epochNow,
	idOf,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	SelectionList,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionWorkspace, type SessionSummary as Summary } from "@earendil-works/pi-roam/v1/sessions";
import { balancerPlugin } from "./plugin.ts";
import { BalancerStore } from "./store.ts";

type Root = Ctx<PiRoamPrincipal>;

/** Every session at work, or stopped at a question. */
export const BusySessions = balancerPlugin.selection("busy-sessions", {
	kinds: [SessionWorkspace],
	depth: "everything",
	where: attention("working", "needs-you"),
	sort: [],
});

/** How long a place is kept for a session not made yet: past it, whoever opened it is gone. */
const OPENING_MS = 2 * 60_000;
/** How long one is kept for a session made that nobody gave work yet. */
const WAITING_MS = 5 * 60_000;
/** How long what a session opened will use may not show in a measure yet. */
const FRESH_MS = 3 * 60_000;

export type Taken = { readonly sessions: number; readonly fresh: number };

export async function takenNow(root: Root): Promise<ReadonlyMap<MachineId, Taken>> {
	const store = await root.get(BalancerStore, {});
	const [{ holds, leads }, busy] = await Promise.all([store.all({}, root), busyNow(root)]);
	const now = epochNow();
	const waiting = holds.filter((hold) => hold.session !== "" && !busy.has(hold.session));
	const over = new Set(
		await overOf(
			waiting.map(({ session }) => session as SessionId),
			root,
		),
	);
	// Whichever way the clock moved: a Pi restored elsewhere may be behind it.
	const age = (at: number) => Math.abs(now - at);
	const past = holds.filter(({ session, at }) =>
		session === ""
			? age(at) > OPENING_MS
			: busy.has(session)
				? age(at) > FRESH_MS
				: age(at) > WAITING_MS || over.has(session),
	);
	if (past.length > 0) await store.drop({ ids: past.map(({ id }) => id) }, root);

	const taken = new Map<MachineId, { sessions: number; fresh: number }>();
	const add = (machine: MachineId, sessions: number, fresh: number) => {
		const has = taken.get(machine) ?? { sessions: 0, fresh: 0 };
		taken.set(machine, { sessions: has.sessions + sessions, fresh: has.fresh + fresh });
	};
	for (const hold of holds) {
		if (past.includes(hold)) continue;
		// One at work is counted below, where it works.
		const counts = hold.session === "" || !(busy.has(hold.session) || leads.includes(hold.session));
		add(hold.machine, counts ? 1 : 0, age(hold.at) < FRESH_MS ? 1 : 0);
	}
	const counted = [...busy].filter((session) => !leads.includes(session));
	const machines = await Promise.all(counted.map(async (session) => (await workplaceOf(session, root))?.machine));
	for (const machine of machines) if (machine !== undefined) add(machine, 1, 0);
	return taken;
}

async function busyNow(root: Root): Promise<ReadonlySet<SessionId>> {
	const list = await root.get(SelectionList, {
		screen: balancerPlugin.id("count"),
		selection: BusySessions.name,
		workspace: PI_WORKSPACE,
	});
	const watch = await list.list.watch(root);
	try {
		// A page at a time, until it has them all.
		for (;;) {
			const { rows, moreAfter } = watch.value;
			if (!moreAfter) return new Set(rows.map(({ row }) => sessionOf(row as WorkspaceId)));
			await list.more(root);
			await until(list.list, (now) => now.rows.length > rows.length || !now.moreAfter, root);
		}
	} finally {
		await watch.stop();
	}
}

/** Of `sessions`, idle now, those that need no place any more: they answered, failed, or are archived or gone. */
async function overOf(sessions: readonly SessionId[], root: Root): Promise<readonly SessionId[]> {
	if (sessions.length === 0) return [];
	const things = await root.get(Things, {});
	const [lines, facts] = await Promise.all([
		things.archivedOf({ workspaces: [...sessions] }, root),
		things.factsOf({ rows: [...sessions] }, root),
	]);
	return sessions.filter((session) => {
		const line = lines.find((each) => each.workspace === session);
		if (line === undefined || line.archived) return true;
		const summary = facts.find((each) => each.row === session)?.summary as Summary | null | undefined;
		return summary != null && (summary.answeredAt > 0 || summary.run === "failed" || summary.run === "stopped");
	});
}

/** Where a session's main conversation works now; `null`: nowhere. */
export async function workplaceOf(session: SessionId, root: Root) {
	const { list } = await root.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
	const { rows } = await until(list, (all) => all.rows.length > 0, root);
	const agent = await root.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
	return agent.location.value;
}
