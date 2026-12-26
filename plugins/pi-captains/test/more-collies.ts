// More collies beside the first of a page's Pi, each with sessions that do what is said of them.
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
import { callAnswer, ids, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { Captain, type CaptainInput, type CrewRole, LogbookKind } from "../contract.ts";
import type { captainPage } from "./issue-page.ts";

export type Does = "works" | "asks" | "fails" | "answers" | "stops";
/** Cut off: the test model can't read it, so the run fails. */
export const BROKEN = "\u0001call bash {";
const SCRIPTS: Record<Does, string[]> = {
	works: [callAnswer("bash", { command: "sleep 200" })],
	stops: [callAnswer("bash", { command: "sleep 200" })],
	asks: [
		callAnswer("codemode", {
			code: `return await tools.pi__things__workspace__ask({ question: "¿Seguimos?", choices: ["Sí", "No"] });`,
		}),
		"Pregunté.",
	],
	fails: [BROKEN],
	answers: ["Listo."],
};
export type Made = { readonly name: string; readonly does: Does; readonly role?: CrewRole };
export type Collie = Awaited<ReturnType<typeof makeCollie>>;
let calls = 0;

/** A collie named `name` in `parent` (Pi, left out) with `sessions`. */
export async function makeCollie(
	{ server, as }: Pick<Awaited<ReturnType<typeof captainPage>>, "server" | "as">,
	{
		name,
		parent,
		sessions = [],
		script = ["ok"],
		...input
	}: CaptainInput & {
		readonly name: string;
		readonly parent?: WorkspaceId;
		readonly sessions?: readonly Made[];
		/** What its own session answers. */
		readonly script?: string[];
	},
) {
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => server.host.root(fn, context);
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const models = async (answers: string[]) => {
		const label = `Faux ${name} ${++calls}`;
		const provider = await testModelProvider(
			server,
			{ workspace: pi, by: as, script: answers, name: label },
			context,
		);
		return { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	};
	const model = await models(script);
	const by = { kind: "person", person: as.person } as const;
	const made = { mission: "", ...input, model };
	const home = await asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		return (await makeWorkspace(things, Captain, { workspace: parent ?? pi, name, input: made, by }, ctx)).workspace;
	});
	const { logbook, captain } = await asServer(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
		const { rows } = await until(list, (all) => all.rows.length > 0, ctx);
		const thing = idOf(LogbookKind, rows[0]!)!;
		const held = withTicks(await ctx.get(LogbookKind.contract, { workspace: home, thing }), "read")!;
		const book = await until(held.book, (each) => each.captain !== null, ctx);
		return { logbook: thing, captain: book.captain as SessionId };
	});
	type Work = NonNullable<ReturnType<typeof workOf>>;
	const workOf = (thing: Awaited<ReturnType<typeof held>>) => withTicks(thing, "work");
	const held = (ctx: Ctx<PiRoamPrincipal>) => ctx.get(LogbookKind.contract, { workspace: captain, thing: logbook });
	/** Acts on its logbook as itself. */
	const lead = <T>(fn: (book: Work, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		server.host.root(async (ctx) => fn(workOf(await held(ctx))!, ctx), context, {
			principal: { kind: "worker", session: captain },
		});
	await asServer(async (ctx) => {
		const thing = await ctx.get(LogbookKind.contract, { workspace: home, thing: logbook });
		await withTicks(thing, "edit")!.setLimit({ limit: 40 }, ctx);
	});
	const start = async ({ name: called, does, role }: Made): Promise<SessionId> => {
		const asked = { name: called, brief: "Work.", call: `more-${++calls}`, model: await models(SCRIPTS[does]), role };
		const { session } = await lead((book, ctx) => book.start(asked, ctx));
		if (does === "stops") await lead((book, ctx) => book.stopCrew({ session }, ctx));
		return session;
	};
	const all: SessionId[] = [];
	for (const each of sessions) all.push(await start(each));
	return { name, home, logbook, captain, sessions: all, lead, start };
}
