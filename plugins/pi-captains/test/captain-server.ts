// What the server tests of issues share: a captain on a Pi of its own, its model answering by a script.
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import {
	ids,
	owner as machineOwner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { type Book, Captain, type CaptainInput, LogbookKind } from "../contract.ts";

/** A captain made with `input` from the plugin in `root`, once it is on board. */
export async function captainServer(root: string, input: CaptainInput, script: string[] = ["ok"]) {
	let t = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, context);
	const owner = await machineOwner(t, context);
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);
	const home = await asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const provider = await testModelProvider(t, { workspace: pi, by: owner, script }, context);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const by = { kind: "person", person: owner.person } as const;
		return (
			await makeWorkspace(things, Captain, { workspace: pi, name: "Mobile", input: { model, ...input }, by }, ctx)
		).workspace;
	});
	const logbook = await asServer(async (ctx) => {
		const list = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
		const { rows } = await until(list.list, (all) => all.rows.length > 0, within("the logbook", ctx));
		return idOf(LogbookKind, rows[0]!)!;
	});
	const held = (workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>) =>
		ctx.get(LogbookKind.contract, { workspace, thing: logbook });
	const workOf = (thing: Awaited<ReturnType<typeof held>>) => withTicks(thing, "work")!;
	const editOf = (thing: Awaited<ReturnType<typeof held>>) => withTicks(thing, "edit")!;
	const bookWhen = (ready: (book: Book) => boolean, what: string) =>
		asServer(async (ctx) => until(withTicks(await held(home, ctx), "read")!.book, ready, within(what, ctx)));
	const captain = (await bookWhen((book) => book.captain !== null, "the captain")).captain as SessionId;
	return {
		captain,
		bookWhen,
		root: asServer,
		errors: () => t.errors,
		/** Acts as the agents of `session`, the captain's by default. */
		lead: <T>(
			fn: (book: ReturnType<typeof workOf>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
			session: SessionId = captain,
		) =>
			t.host.root(async (ctx) => fn(workOf(await held(session, ctx)), ctx), context, {
				principal: { kind: "worker", session },
			}),
		/** Acts as a person who may edit the logbook. */
		edit: <T>(fn: (book: ReturnType<typeof editOf>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
			asServer(async (ctx) => fn(editOf(await held(home, ctx)), ctx)),
		/** The same, as the person this Pi is of. */
		person: <T>(fn: (book: ReturnType<typeof editOf>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
			t.host.root(async (ctx) => fn(editOf(await held(home, ctx)), ctx), context, { principal: owner }),
		restart: async () => {
			t = await t.restart(context);
		},
		close: () => t.close(context),
	};
}
export type CaptainServer = Awaited<ReturnType<typeof captainServer>>;
