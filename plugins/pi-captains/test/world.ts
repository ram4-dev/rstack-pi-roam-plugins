// A real server with machines of the test's own and captains to act as, for the tests of where crew sessions go.
import { cp, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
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
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import {
	ids,
	owner as machineOwner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { Captain, type LogbookId, LogbookKind, type PlaceAsked } from "../contract.ts";
import { shared, TestMachine } from "./machines/contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const MACHINES = fileURLToPath(new URL("./machines/", import.meta.url));

export type Aboard = { readonly home: WorkspaceId; readonly logbook: LogbookId; readonly captain: SessionId };

export let t: TestServer;
export let folder: string;
export let owner: PagePerson;
export let one: Aboard;
let calls = 0;
export const machines = new Map<string, string>();

export const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);

/** Runs `fn` on the logbook as captain `who`'s own agent holds it. */
export const as = <T>(who: Aboard, fn: (book: Work, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	t.host.root(async (ctx) => fn(await workOf(who, ctx), ctx), context, {
		principal: { kind: "worker", session: who.captain },
	});
export const workOf = async (who: Aboard, ctx: Ctx<PiRoamPrincipal>) =>
	withTicks(await ctx.get(LogbookKind.contract, { workspace: who.captain, thing: who.logbook }), "work")!;
type Work = Awaited<ReturnType<typeof workOf>>;

export const start = (who: Aboard, asked: PlaceAsked & { issue?: number | string } = {}) =>
	as(who, async (book, ctx) => {
		const call = String(++calls);
		return (await book.start({ name: `Crew ${call}`, brief: "Work.", call, ...asked }, ctx)).session;
	});
export const crew = (who: Aboard) => as(who, async (book, ctx) => [...(await book.listCrew({}, ctx))]);
export const release = (who: Aboard, session: SessionId) => as(who, (book, ctx) => book.letGo({ session }, ctx));

export async function captain(name: string, mission = "", script: string[] = ["ok"]): Promise<Aboard> {
	return asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const provider = await testModelProvider(t, { workspace: pi, by: owner, script }, context);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const by = { kind: "person", person: owner.person } as const;
		const input = { mission, model, folder: ids.folder(folder) };
		const { workspace: home } = await makeWorkspace(things, Captain, { workspace: pi, name, input, by }, ctx);
		const list = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
		const { rows } = await until(list.list, (all) => all.rows.length > 0, within("the logbook", ctx));
		const logbook = idOf(LogbookKind, rows[0]!)!;
		const held = await ctx.get(LogbookKind.contract, { workspace: home, thing: logbook });
		const { captain } = await until(
			withTicks(held, "read")!.book,
			(book) => book.captain !== null,
			within("the captain", ctx),
		);
		return { home, logbook, captain: captain! };
	});
}

export async function machine(name: string, how: "works" | "fails" | "hangs" = "works"): Promise<string> {
	const id = await asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: owner.person } as const;
		const workspace = await things.pi({}, ctx);
		return (await makeThing(things, TestMachine, { workspace, name, input: {}, by }, ctx)).thing;
	});
	shared.captainsTestMachines!.how.set(id, how);
	machines.set(name, id);
	return id;
}

/** Where a session works. */
export const locationOf = (session: SessionId) =>
	asServer(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
		const { rows } = await until(list, (all) => all.rows.length > 0, within("its agent", ctx));
		const thing = idOf(AgentKind, rows[0]!)!;
		return (await ctx.get(AgentKind.contract, { workspace: session, thing })).location.value;
	});

/** Starts the world, its captain `one` aboard and answering by `script`; for a `beforeEach`. */
export async function open(beside: readonly string[] = [], script?: string[]): Promise<void> {
	machines.clear();
	folder = await realpath(await mkdtemp(join(tmpdir(), "captains-places-")));
	shared.captainsTestMachines = { home: folder, how: new Map() };
	// A plugin lies in no other plugin's folder: the machines' runs from a copy.
	const machinesPlugin = join(folder, "test-machines");
	await cp(MACHINES, machinesPlugin, { recursive: true });
	t = await testServer({ plugins: [ROOT, machinesPlugin, ...beside, TEST_MODEL_PROVIDER] }, context);
	owner = await machineOwner(t, context);
	one = await captain("One", "", script);
}

/** Ends it; for an `afterEach`. */
export async function close(): Promise<void> {
	await t?.close(context);
	await rm(folder, { recursive: true, force: true });
}

/** Restarts the server on its data. */
export async function restart(): Promise<void> {
	t = await t.restart(context);
}
