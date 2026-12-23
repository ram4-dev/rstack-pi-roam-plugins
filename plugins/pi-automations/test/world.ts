// A real server with Captains and Balancer beside this plugin, and a model that answers by a script.
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type IdOf,
	idOf,
	type PiRoamPrincipal,
	RequestInbox,
	type SessionId,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ids,
	owner as machineOwner,
	openPage,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	type Viewport,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { CaptainPlace } from "../captains.ts";
import { type AutomationId, AutomationKind, type Card, DeskKind, type Owner, type Plan } from "../contract.ts";
import { Store } from "../store.ts";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
const beside = (name: string) => fileURLToPath(new URL(`../../${name}/`, import.meta.url));
export const { CAPTAINS_DIR: CAPTAINS = beside("pi-captains"), BALANCER_DIR: BALANCER = beside("pi-balancer") } =
	process.env;

export const zone = "America/Argentina/Buenos_Aires";
export const MINUTE = 60_000;
type Limit = (args: { limit: number }, ctx: Root) => Promise<null>;
export type Root = Ctx<PiRoamPrincipal>;

export async function world(
	plugins: readonly string[] = [CAPTAINS, BALANCER],
	script: string[] = ["Done."],
	root = ROOT,
) {
	return over(await testServer({ plugins: [root, ...plugins, TEST_MODEL_PROVIDER] }, context), script);
}

/** The same with a page open on it, signed in as the owner. */
export async function pageWorld(viewport: Viewport, script: string[]) {
	const { WORKSPACES_DIR, WORKING_DIR } = process.env;
	const more = [WORKSPACES_DIR, WORKING_DIR].filter((each) => each !== undefined);
	const page = await openPage(
		{ plugins: [ROOT, CAPTAINS, BALANCER, ...more, TEST_MODEL_PROVIDER], as: machineOwner, viewport },
		context,
	);
	return { page, w: await over(page.server, script) };
}

async function over(server: TestServer, script: string[]) {
	let t = server;
	const owner = await machineOwner(t, context);
	const asServer = <T>(fn: (ctx: Root) => Promise<T>) => t.host.root(fn, context);
	const by = { kind: "person", person: owner.person } as const;
	const { pi, model } = await asServer(async (ctx) => {
		const pi = await (await ctx.get(Things, {})).pi({}, ctx);
		const provider = await testModelProvider(t, { workspace: pi, by: owner, script }, context);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const { list } = await ctx.get(ThingsList, { workspace: pi, kind: SessionDefaultsKind.name, from: "" });
		const { rows } = await until(list, ({ rows }) => rows.length > 0, within("the defaults", ctx));
		const defaults = await ctx.get(SessionDefaultsKind.contract, {
			workspace: pi,
			thing: idOf(SessionDefaultsKind, rows[0]!)!,
		});
		await withTicks(defaults, "edit")!.setFields({ model }, ctx);
		return { pi, model };
	});
	const thingAt = (workspace: WorkspaceId, kind: { name: string }) =>
		asServer(async (ctx) => {
			const { list } = await ctx.get(ThingsList, { workspace, kind: kind.name as never, from: "" });
			return (await until(list, ({ rows }) => rows.length > 0, within(kind.name, ctx))).rows[0]!;
		});
	const childrenOf = (workspace: WorkspaceId) =>
		asServer(async (ctx) => {
			const watch = await (await ctx.get(Workspace, { workspace })).children.watch(ctx);
			await watch.stop();
			return watch.value.rows;
		});
	/** As a person over their own link. */
	const as = async <T>(who: PagePerson, fn: (ctx: Root) => Promise<T>): Promise<T> =>
		(await t.client(who, context)).root(fn, context);
	const held = async (automation: AutomationId, workspace: WorkspaceId, ctx: Root) =>
		ctx.get(AutomationKind.contract, { workspace, thing: automation });
	const card = (automation: AutomationId, ready: (card: Card) => boolean, what: string, workspace = pi) =>
		asServer(async (ctx) =>
			until(withTicks(await held(automation, workspace, ctx), "read")!.card, ready, within(what, ctx)),
		);
	const editOf = (ref: Awaited<ReturnType<typeof held>>) => withTicks(ref, "edit")!;
	const deskAt = (thing: IdOf<typeof DeskKind>, ctx: Root) => ctx.get(DeskKind.contract, { workspace: pi, thing });
	const deskEditOf = (ref: Awaited<ReturnType<typeof deskAt>>) => withTicks(ref, "edit")!;
	return {
		pi,
		owner,
		by,
		asServer,
		as,
		childrenOf,
		card,
		server: () => t,
		restart: async () => {
			t = await t.restart(context);
		},
		/** Puts in the code changed on disk, as `pi-roam apply` does. */
		apply: async () => {
			await until(t.plugins, ({ dirty }) => dirty.length > 0, context);
			await t.apply(context);
		},
		close: () => t.close(context),
		captain: (name: string, workspace = pi) =>
			asServer(async (ctx) => {
				const things = await ctx.get(Things, {});
				const { workspace: place } = await makeWorkspace(
					things,
					CaptainPlace,
					{ workspace, name, input: { model } as never, by },
					ctx,
				);
				const { children } = await ctx.get(Workspace, { workspace: place });
				const { rows } = await until(children, ({ rows }) => rows.length > 0, within("the captain", ctx));
				return { place, session: rows[0]!.workspace as SessionId };
			}),
		session: (name: string, workspace = pi, on: typeof model | null = model) =>
			asServer(async (ctx) => {
				const things = await ctx.get(Things, {});
				const made = await makeWorkspace(
					things,
					SessionWorkspace,
					{ workspace, name, input: { model: on }, by },
					ctx,
				);
				return made.workspace as SessionId;
			}),
		/** Made by the owner, as they do on the page. */
		automation: (plan: Partial<Plan> & Pick<Plan, "act">, workspace = pi, name = "Auto") =>
			asServer(async (ctx) => {
				const input = {
					...{ when: { kind: "every", minutes: 60, from: 0, zone } as const, missed: "once", overlap: "skip" },
					...{ tell: false, ...plan },
				} as Plan;
				return (await makeThing(await ctx.get(Things, {}), AutomationKind, { workspace, name, input, by }, ctx))
					.thing;
			}),
		/** As if it had been saved `ago` milliseconds back: what fell since is due now. */
		past: (automation: AutomationId, ago: number, change: { plan?: Partial<Plan>; owner?: Owner } = {}) =>
			asServer(async (ctx) => {
				const store = await ctx.get(Store, {});
				const job = (await store.get({ automation }, ctx))!;
				const plan = { ...job.plan, ...change.plan };
				await store.add({ automation, plan, owner: change.owner ?? job.owner, now: Date.now() - ago }, ctx);
			}),
		/** Makes the clock look now. */
		poke: () => desk((edit, ctx) => edit.setLimits({}, ctx)),
		desk,
		setCrewLimit: (place: WorkspaceId, row: { thing: unknown }, limit: number) =>
			asServer(async (ctx) => {
				const { LogbookKind } = await import(new URL("contract.ts", `file://${CAPTAINS}`).href);
				const book = await ctx.get(LogbookKind.contract, { workspace: place, thing: row.thing } as never);
				await (withTicks(book as never, "edit" as never) as never as { setLimit: Limit }).setLimit({ limit }, ctx);
			}),
		edit: <T>(
			automation: AutomationId,
			fn: (edit: ReturnType<typeof editOf>, ctx: Root) => Promise<T>,
			who = owner,
			workspace = pi,
		) =>
			as(who, async (ctx) => {
				return fn(editOf(await held(automation, workspace, ctx)), ctx);
			}),
		thingAt,
		inbox: () =>
			as(owner, async (ctx) => (await (await ctx.get(RequestInbox, {})).actionablePage({ limit: 20 }, ctx)).rows),
		/** The section's address, as seen from `workspace`. */
		boardPath: async (workspace = pi) =>
			`/at/w/${workspace}/t/${(await thingAt(pi, DeskKind)).thing}?app=${CodingApp}`,
	};
	async function desk<T>(fn: (edit: ReturnType<typeof deskEditOf>, ctx: Root) => Promise<T>): Promise<T> {
		const row = await thingAt(pi, DeskKind);
		return as(owner, async (ctx) => fn(deskEditOf(await deskAt(idOf(DeskKind, row)!, ctx)), ctx));
	}
}
export type World = Awaited<ReturnType<typeof world>>;
