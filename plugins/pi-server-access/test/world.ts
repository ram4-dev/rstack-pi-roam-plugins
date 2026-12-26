// A Pi of its own with real workers, commands and terminals; a model that follows a script; and the owner's page as an
// object. The plugin runs from a copy, as a plugin never lies beside Pi's own package.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { cp, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { callerKey, makeWorkspace, OneThing, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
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
} from "@earendil-works/pi-roam/v1/testing";
import { Access, type AgentRow, type View } from "../contract.ts";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
type Root = Ctx<PiRoamPrincipal>;

/** Copies a plugin without what is installed or tested in it. */
export const copyPlugin = (from: string, to: string) =>
	cp(from, to, {
		recursive: true,
		filter: (path) => !["node_modules", "test", ".git", "shots"].includes(relative(from, path).split(sep)[0]!),
	});

export const bash = (command: string) => callAnswer("bash", { command });
export const script = (code: string) => callAnswer("codemode", { code });
export const T = "tools.pi__things__workspace__";
/** A script that leaves how `call` went in the session's name: its agents may write that without a machine. */
export const told = (call: string) =>
	script(
		`let r; try { r = "YES " + JSON.stringify(await (${call})) } catch (e) { r = "NO " + String(e.message ?? e) }` +
			`await tools.pi__sessions__session__configure({ name: r.slice(0, 180) }); return r;`,
	);

/** `installed`: as a person installs it, so that it can be turned off; it comes turned off. */
export async function world(beside: readonly string[] = [], installed = false) {
	const folder = await realpath(await mkdtemp(join(tmpdir(), "sa-")));
	const own = join(folder, "p", "pi-server-access");
	await copyPlugin(ROOT, own);
	let t: TestServer = await testServer(
		{ plugins: [...(installed ? [] : [own]), ...beside, TEST_MODEL_PROVIDER, TEST_PLACES], idleMs: 300_000 },
		context,
	);
	if (installed) {
		await copyPlugin(ROOT, join(t.userRoot, "pi-server-access"));
		await t.apply(context);
	}
	const owner: PagePerson = await machineOwner(t, context);
	const by = { kind: "person", person: owner.person } as const;
	const asServer = <A>(fn: (ctx: Root) => Promise<A>): Promise<A> => t.host.root(fn, context) as Promise<A>;
	const as = <A>(principal: PiRoamPrincipal, fn: (ctx: Root) => Promise<A>): Promise<A> =>
		t.host.root(fn, context, { principal }) as Promise<A>;
	const { pi, device } = await asServer(async (ctx) => ({
		pi: await (await ctx.get(Things, {})).pi({}, ctx),
		device: (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value as never as string,
	}));
	let asked = 0;
	let shared: Awaited<ReturnType<typeof w.model>> | undefined;
	const size = (name: string) => (existsSync(join(folder, name)) ? statSync(join(folder, name)).size : 0);
	const w = {
		by,
		folder,
		owner,
		pi,
		device,
		asServer,
		as,
		server: () => t,
		switch: async (on: boolean) => {
			const runtime = (await t.host.registry(ServerRuntime, context)).value;
			const request = { plugins: ["ram4.server-access"], on } as never;
			const answer = await runtime.plugins.change({ kind: "switch", request }, context);
			if (answer.kind !== "delivered") throw new Error(JSON.stringify(answer));
		},
		stop: () => t.stop(context),
		restart: async () => {
			t = await t.restart(context);
		},
		file: (name: string) => join(folder, name),
		read: (name: string) => (existsSync(join(folder, name)) ? readFileSync(join(folder, name), "utf8") : null),
		size,
		/** A command that goes on writing in `name`. */
		loop: (name: string) => `while :; do printf x >> ${join(folder, name)}; sleep 0.2; done`,
		grows: async (name: string) => {
			const before = size(name);
			await pause(900);
			return size(name) > before;
		},
		place: (name: string, workspace: WorkspaceId = pi) =>
			asServer(
				async (ctx) =>
					(await makeWorkspace(await ctx.get(Things, {}), Place, { workspace, name, input: {}, by }, ctx))
						.workspace,
			),
		/** The model a session follows: each of its requests takes the script's next answer. */
		model: async (name: string, answers: string[]) => {
			const provider = await testModelProvider(t, { workspace: pi, by: owner, script: answers, name }, context);
			return { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		},
		session: async (name: string, answers: string[] = ["ok"], workspace: WorkspaceId = pi): Promise<SessionId> => {
			const model = await w.model(`M ${name}`, answers);
			return asServer(async (ctx) => {
				const args = { workspace, name, input: { model } as never, by };
				return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, args, ctx)).workspace);
			});
		},
		/** `count` sessions that follow one model, a few at a time. */
		many: async (name: string, count: number, workspace: WorkspaceId = pi): Promise<SessionId[]> => {
			shared ??= await w.model("Many", ["ok"]);
			const model = shared;
			const made: SessionId[] = [];
			for (let from = 0; from < count; from += 10)
				made.push(
					...(await Promise.all(
						Array.from({ length: Math.min(10, count - from) }, (_none, n) =>
							asServer(async (ctx) => {
								const args = { workspace, name: `${name} ${from + n}`, input: { model } as never, by };
								const { workspace: at } = await makeWorkspace(
									await ctx.get(Things, {}),
									SessionWorkspace,
									args,
									ctx,
								);
								return sessionOf(at);
							}),
						),
					)),
				);
			return made;
		},
		/** The sessions there are, by Pi's own places and not by the plugin's list. */
		sessions: (workspace: WorkspaceId = pi) =>
			asServer(async (ctx) => {
				const { children } = await ctx.get(Workspace, { workspace });
				return (await until(children, () => true, ctx)).rows.map((row) => row.workspace as string);
			}),
		/** Once it is cut, and what it ran is ended. */
		settled: (session: SessionId) =>
			eventually("it is ended", async () => {
				const row = await w.row(session);
				return !row.may && !row.ending;
			}),
		say: (session: SessionId, text = "Go on.") =>
			asServer(async (ctx) =>
				(await ctx.get(SessionControl, { session })).send(
					{
						text,
						author: { kind: "person", person: owner.person, name: owner.name },
						requestId: `r${asked++}`,
					} as never,
					ctx,
				),
			),
		idle: (session: SessionId) =>
			eventually("an idle session", () =>
				asServer(
					async (ctx) => (await (await ctx.get(SessionControl, { session })).answer({}, ctx)).state === "idle",
				),
			),
		turn: async (session: SessionId) => {
			await w.say(session);
			await pause(200);
			await w.idle(session);
		},
		nameOf: (session: string) =>
			asServer(async (ctx) => (await ctx.get(Workspace, { workspace: session as never })).info.value.name),
		/** Pi's own answer: whether the session's agents may use the machine. */
		may: (session: SessionId) =>
			asServer(async (ctx) => {
				const answer = await (await ctx.get(Things, {})).answerOf(
					{ workspace: session, thing: device as never, callerKey: callerKey({ kind: "worker", session }) },
					ctx,
				);
				return answer?.ticks.includes("work") === true;
			}),
		share: <A>(
			who: PiRoamPrincipal,
			workspace: WorkspaceId,
			fn: (share: Share, ctx: Root) => Promise<A>,
		): Promise<A> =>
			as(who, async (ctx) => {
				const share = withTicks(await ctx.get(Workspace, { workspace }), "share");
				if (share === undefined) throw new Error("no Share there");
				return fn(share, ctx);
			}),
		role: (session: SessionId, role: "admin" | "editor", at: WorkspaceId = pi) =>
			w.share(owner, at, (share, ctx) => share.setRole({ party: { kind: "agent", session }, role }, ctx)),
		/** What the owner's page does. */
		access: <A>(fn: (access: Held, ctx: Root) => Promise<A>, who: PiRoamPrincipal = owner): Promise<A> =>
			as(who, async (ctx) => fn(await ctx.get(Access, {}), ctx)),
		view: () =>
			w.access(async (access, ctx) => {
				await until(access.view, ({ ready }) => ready, ctx);
				// Looked at anew: the first may be from before what the test just did.
				const watch = await access.view.watch(ctx);
				watch.start(async () => undefined);
				await pause(3_300);
				const { value } = watch;
				await watch.stop();
				return value as View;
			}),
		row: async (session: SessionId): Promise<AgentRow> =>
			(await w.view()).agents.find((agent) => agent.session === session)!,
		cutAll: (lower = true) => w.access((access, ctx) => access.cutAll({ lower }, ctx)),
		restore: () => w.access((access, ctx) => access.restore({}, ctx)),
		give: (session: SessionId) => w.access((access, ctx) => access.give({ session }, ctx)),
		/** What a person does in Pi itself, and not here: a role of its own on the machine. */
		inPi: (session: SessionId, role: "none" | "editor" | "admin" | "unset") =>
			w.share(owner, pi, (share, ctx) => {
				const party = { kind: "agent", session } as const;
				return role === "unset"
					? share.unsetRole({ party, thing: device as never }, ctx)
					: share.setRole({ party, role, thing: device as never }, ctx);
			}),
		cut: (session: SessionId, lower = false) =>
			w.access((access, ctx) => access.cut({ sessions: [session], lower }, ctx)),
		archive: async (session: SessionId, archived: boolean, from: WorkspaceId = pi) => {
			// Pi refuses while a session just made is still being set up.
			for (let tries = 0; ; tries++) {
				try {
					return await as(owner, async (ctx) =>
						withTicks(await ctx.get(Workspace, { workspace: from }), "move")!.archiveWorkspace(
							{ workspace: session, archived },
							ctx,
						),
					);
				} catch (error) {
					if (tries > 50 || !String(error).includes("still being made")) throw error;
					await pause(100);
				}
			}
		},
		close: async () => {
			await t.close(context);
			// What a test let loose on purpose.
			spawnSync("pkill", ["-9", "-f", `^sh -c .*${folder}/`]);
			await rm(folder, { recursive: true, force: true });
		},
	};
	return w;
}
export type World = Awaited<ReturnType<typeof world>>;
type Held = Awaited<ReturnType<typeof holdAccess>>;
type Share = NonNullable<ReturnType<typeof shareOf>>;
const holdAccess = (ctx: Root) => ctx.get(Access, {});
const shareOf = (held: Awaited<ReturnType<typeof holdPlace>>) => withTicks(held, "share");
const holdPlace = (ctx: Root) => ctx.get(Workspace, { workspace: "" as WorkspaceId });

export const agentOf = (session: SessionId): PiRoamPrincipal => ({ kind: "worker", session });
export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export async function eventually(what: string, ready: () => unknown, ms = 40_000): Promise<void> {
	const end = Date.now() + ms;
	while (!(await ready())) {
		if (Date.now() > end) throw new Error(`not yet: ${what}`);
		await pause(100);
	}
}
