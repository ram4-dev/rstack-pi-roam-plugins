// The sessions agents open with this plugin's own tool: made as those agents, and when one had to wait in the queue,
// made as its turn comes, with a message to the session that asked.

import type { Static } from "@earendil-works/pi-roam/v1";
import {
	type Ctx,
	forbidden,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { type LocationChoiceInput, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { Waiter } from "./contract.server.ts";
import type { Asker, PlaceAsked, Placer } from "./placer.ts";
import { balancerPlugin } from "./plugin.ts";
import { BalancerStore } from "./store.ts";

type Root = Ctx<PiRoamPrincipal>;

/** What is kept of a session of an agent's while it waits. */
export type Own = {
	readonly workspace: WorkspaceId;
	readonly name: string;
	readonly model?: Static<typeof ModelChoice> | undefined;
	readonly shared?: boolean | undefined;
	/** The session that asked. */
	readonly by: SessionId;
	/** Those of that name there before the first try to make it: one more was left by a cut. */
	readonly before?: readonly SessionId[];
};

/** Makes it as the agents that asked, as their own `make` does: the same rights, defaults and privacy. */
export const makeAs = (
	placer: Placer,
	principal: PiRoamPrincipal,
	own: Own,
	location: LocationChoiceInput,
	root: Root,
) =>
	placer.asServer(
		async (ctx) => {
			const { workspace, name, model, shared } = own;
			const make = withTicks(await ctx.get(Workspace, { workspace }), "make");
			if (make === undefined)
				throw forbidden("balancer: you may not make a session there: it needs Editor (agents)");
			const input = {
				location,
				...(model === undefined ? {} : { model }),
				...(shared === undefined ? {} : { shared }),
			};
			const made = await make.makeWorkspace({ kind: SessionWorkspace.name, name, input }, ctx);
			return sessionOf(made.workspace);
		},
		root,
		principal,
	);

async function sessionsNamed({ workspace, name }: Own, root: Root): Promise<readonly SessionId[]> {
	const { rows } = await until((await root.get(Workspace, { workspace })).children, () => true, root);
	return rows
		.filter((row) => row.kind === SessionWorkspace.name && row.name === name)
		.map((row) => sessionOf(row.workspace));
}

export function ownWaiter(placer: Placer): Waiter {
	const tell = async (id: string, by: SessionId, what: string, text: string, root: Root) =>
		(await root.get(SessionControl, { session: by })).send(
			{
				text,
				author: { kind: "plugin", plugin: balancerPlugin.name, name: "Balancer" },
				requestId: `balancer:${id}:${what}`,
				whenBusy: "followUp",
			},
			root,
		);
	const rowOf = async (id: string, root: Root) =>
		(await (await root.get(BalancerStore, {})).waiting({}, root)).find((row) => row.id === id);
	return {
		origin: balancerPlugin.name,
		granted: async (id, root) => {
			const row = await rowOf(id, root);
			if (row === undefined) return;
			const asker = JSON.parse(row.asker) as Asker;
			let own = JSON.parse(row.extra) as Own;
			const make = async (location: LocationChoiceInput) => {
				const here = await sessionsNamed(own, root);
				const left = own.before === undefined ? undefined : here.find((each) => !own.before!.includes(each));
				if (left !== undefined) return left;
				if (own.before === undefined) {
					own = { ...own, before: here };
					await (await root.get(BalancerStore, {})).keepWith({ id, extra: JSON.stringify(own) }, root);
				}
				return makeAs(placer, asker.principal, own, location, root);
			};
			const ticket = { id, origin: balancerPlugin.name, name: row.name, by: row.by };
			const placed = await placer.place(asker, JSON.parse(row.asked) as PlaceAsked, make, root, ticket);
			if (!placed.opened) return;
			await tell(
				id,
				own.by,
				"opened",
				`The session "${own.name}" you asked for had to wait, and is open now on ${placed.machine}: ${placed.session}, ` +
					`in ${placed.folder ?? "no folder"}. Its agents wait for your message.`,
				root,
			);
		},
		ended: async (id, how, why, root) => {
			const row = await rowOf(id, root);
			if (row === undefined) return;
			const { by, name } = JSON.parse(row.extra) as Own;
			await tell(
				id,
				by,
				how,
				`The session "${name}" that waited in the queue was not opened: ${endOf(how)}${why}`,
				root,
			);
		},
	};
}

const endOf = (how: "expired" | "cancelled" | "refused") => (how === "cancelled" ? "" : "it waits no more. ");
