// A real server with machines of the test's own and a session whose agents open others, for the balancer's tests.
import { cp, mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	type PagePerson,
	Place,
	TEST_MODEL_PROVIDER,
	TEST_PLACES,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { BalancerKind, type MachineRule, type Opened } from "../contract.ts";
import { ROOMY, type Says, shared, TestMachine } from "./machines/contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const MACHINES = fileURLToPath(new URL("./machines/", import.meta.url));

export let t: TestServer;
export let folder: string;
export let owner: PagePerson;
/** The place sessions are made in, and the session whose agents ask, both Editors there. */
export let home: WorkspaceId;
export let asker: SessionId;

export const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);

/** The kind the balancer is held by: an older one while an older plugin runs. */
let kind: typeof BalancerKind = BalancerKind;
export const through = (which: typeof BalancerKind) => {
	kind = which;
};

/** The balancer as `principal` holds it, at Pi (`session`: at the session of an agent). */
export async function held(ctx: Ctx<PiRoamPrincipal>, session?: SessionId) {
	const { pi, thing } = await asServer(async (root) => {
		const pi = await (await root.get(Things, {})).pi({}, root);
		const list = await root.get(ThingsList, { workspace: pi, kind: BalancerKind.name, from: "" });
		const { rows } = await until(list.list, (all) => all.rows.length > 0, within("the balancer", root));
		return { pi, thing: idOf(BalancerKind, rows[0]!)! };
	});
	return ctx.get(kind.contract, { workspace: session ?? pi, thing });
}

type Edit = NonNullable<ReturnType<typeof editing>>;
const editing = (ref: Awaited<ReturnType<typeof held>>) => withTicks(ref, "edit");
/** Acts as the owner in the balancer's Settings. */
export const asOwner = <T>(fn: (edit: Edit, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	t.host.root(async (ctx) => fn(editing(await held(ctx))!, ctx), context, { principal: owner });
type Use = NonNullable<ReturnType<typeof using>>;
const using = (ref: Awaited<ReturnType<typeof held>>) => withTicks(ref, "use");
/** Acts as the agents of `session`. */
export const asAgents = <T>(session: SessionId, fn: (use: Use, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	t.host.root(async (ctx) => fn(using(await held(ctx, session))!, ctx), context, {
		principal: { kind: "worker", session },
	});

/** Whether the agents of `session` may change the settings. */
export const mayEdit = (session: SessionId) =>
	t.host.root(async (ctx) => editing(await held(ctx, session)) !== undefined, context, {
		principal: { kind: "worker", session },
	});

/** A machine named `name`, with room unless it `says` else. */
export async function machine(
	name: string,
	{ how = "works", ...says }: Partial<Says> & { how?: "works" | "fails" | "hangs" } = {},
): Promise<MachineId> {
	const id = await asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: owner.person } as const;
		const workspace = await things.pi({}, ctx);
		return (await makeThing(things, TestMachine, { workspace, name, input: {}, by }, ctx)).thing;
	});
	shared.balancerTestMachines!.how.set(id, how);
	shared.balancerTestMachines!.says.set(id, { id, ...ROOMY, ...says });
	return id;
}

/** From now on `machine` says that too, or answers in another way. */
export const says = (machine: MachineId, now: Partial<Says>, how: "works" | "fails" | "hangs" = "works") => {
	const { says, how: hows } = shared.balancerTestMachines!;
	says.set(machine, { ...says.get(machine)!, ...now });
	hows.set(machine, how);
};

/** From now on `machine` has none of the folders asked for, or has them again. */
export const hasFolders = (machine: MachineId, has: boolean) => {
	const { noFolder } = shared.balancerTestMachines!;
	if (has) noFolder.delete(machine);
	else noFolder.add(machine);
};

/** From now on another machine, `id`, answers as `machine`. */
export const becomes = (machine: MachineId, id: string) => {
	const { says } = shared.balancerTestMachines!;
	says.set(machine, { ...says.get(machine)!, id });
};

export const dispatchFile = () => join(t.home, ".config/rstack/dispatch.json");
/** Writes rstack's file where Pi runs: `content` as JSON, or a text as it is. */
export async function writeDispatch(content: unknown): Promise<void> {
	await mkdir(dirname(dispatchFile()), { recursive: true });
	await writeFile(dispatchFile(), typeof content === "string" ? content : JSON.stringify(content));
}

/** Lets `machine` in, with `rule`. */
export const allow = (machine: MachineId, rule: Partial<MachineRule> = {}) =>
	asOwner((edit, ctx) => edit.setMachine({ machine, rule: { receives: "on", ...rule } }, ctx));

type OpenArgs = Partial<Omit<Parameters<Use["open"]>[0], "workspace">>;
/** Asks for a session as the asker's agents: it waits where there is no room. */
export const ask = (asked: OpenArgs = {}) =>
	asAgents(asker, (use, ctx) => use.open({ workspace: home, name: "Asked", ...asked }, ctx));
/** Opens a session as the asker's agents, or not at all. */
export const open = async (asked: OpenArgs = {}): Promise<Opened> => {
	// One from before the queue doesn't know of it, and says no at once anyway.
	const answer = await ask({ name: "Opened", ...(kind === BalancerKind ? { queue: false } : {}), ...asked });
	if (answer.opened === "queued") throw new Error("it waits");
	return answer;
};
/** Opens one that must open; its session and machine. */
export async function opened(asked: OpenArgs = {}) {
	const answer = await open(asked);
	if (answer.opened === "no") throw new Error(`not opened: ${JSON.stringify(answer)}`);
	return answer;
}

/** Gives `session` work: a message as a plugin's. */
export const tell = (session: SessionId, text = "Work.") =>
	asServer(async (ctx) =>
		(await ctx.get(SessionControl, { session })).send(
			{
				text,
				author: { kind: "plugin", plugin: ids.plugin("test.maker"), name: "Test" },
				requestId: `tell:${Math.random()}`,
			},
			ctx,
		),
	);
/** Lets every session at work end its turn with its answer. */
export const finish = () => writeFile(join(folder, "done"), "");
/** Keeps those given work from now on at it. */
export const unfinish = () => rm(join(folder, "done"), { force: true });
export const stop = (session: SessionId) =>
	asServer(async (ctx) => (await ctx.get(SessionControl, { session })).stop({}, ctx));

/** What the sessions on machine `name` take now. */
export const sessionsOn = async (name: string) =>
	(await asAgents(asker, (use, ctx) => use.machines({ workspace: home }, ctx))).machines.find(
		(each) => each.name === name,
	)!.sessions;

/** Waits until `ready`. */
export async function eventually(what: string, ready: () => Promise<boolean>): Promise<void> {
	for (let tries = 0; !(await ready()); tries++) {
		if (tries > 300) throw new Error(`not yet: ${what}`);
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
}

/** The sessions of the test's place, but the asker. */
export const sessions = () =>
	asServer(async (ctx) => {
		const list = await (await ctx.get(Workspace, { workspace: home })).children.watch(ctx);
		await list.stop();
		return list.value.rows.filter((row) => row.workspace !== asker);
	});

/** Copies the plugin in `from` without what is installed or tested in it. */
export const copyPlugin = (from: string, to: string) =>
	cp(from, to, {
		recursive: true,
		filter: (path) => !["node_modules", "test", ".git"].includes(relative(from, path).split(sep)[0]!),
	});

/** Starts the world, with the plugins `beside` too; for a `beforeEach`. A session given work is at it until `finish`. */
export async function start(
	beside: readonly string[] = [],
	serve = (plugins: readonly string[]) => testServer({ plugins }, context),
	script?: (home: WorkspaceId) => string[],
): Promise<void> {
	folder = await realpath(await mkdtemp(join(tmpdir(), "balancer-")));
	shared.balancerTestMachines = { home: folder, how: new Map(), says: new Map(), noFolder: new Set(), asked: [] };
	// A plugin lies in no other plugin's folder, and Pi's own are below this one's node_modules: both run from copies.
	const plugins = [join(folder, "pi-balancer"), join(folder, "test-machines")] as const;
	await copyPlugin(ROOT, plugins[0]);
	await cp(MACHINES, plugins[1], { recursive: true });
	t = await serve([...plugins, ...beside, TEST_MODEL_PROVIDER, TEST_PLACES]);
	owner = await machineOwner(t, context);
	const by = { kind: "person", person: owner.person } as const;
	const working = callAnswer("bash", { command: `while [ ! -e ${folder}/done ]; do sleep 0.1; done` });
	await asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		({ workspace: home } = await makeWorkspace(things, Place, { workspace: pi, name: "Home", input: {}, by }, ctx));
		const provider = await testModelProvider(
			t,
			{ workspace: pi, by: owner, script: script?.(home) ?? [working, "Done.", working, "Done again."] },
			context,
		);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const defaults = { model, location: null, shared: true, opensWith: null };
		await makeThing(things, SessionDefaultsKind, { workspace: home, name: "Defaults", input: { defaults }, by }, ctx);
		const made = await makeWorkspace(
			things,
			SessionWorkspace,
			{ workspace: home, name: "Asker", input: {}, by },
			ctx,
		);
		asker = sessionOf(made.workspace);
	});
	await t.host.root(
		async (ctx) => {
			const share = withTicks(await ctx.get(Workspace, { workspace: home }), "share")!;
			await share.setRole({ party: { kind: "agent", session: asker }, role: "editor" }, ctx);
		},
		context,
		{ principal: owner },
	);
}

export async function restart(): Promise<void> {
	t = await t.restart(context);
}

/** Ends it; for an `afterEach`. */
export async function close(): Promise<void> {
	through(BalancerKind);
	delete process.env.RSTACK_DISPATCH;
	await t?.close(context);
	// Nothing was made yet where the start itself failed: that is what is to be read.
	if (folder !== undefined) await rm(folder, { recursive: true, force: true });
}
