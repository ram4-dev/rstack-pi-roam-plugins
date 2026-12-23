// A Pi with the real Captains and Working sessions, from clones beside this one (CAPTAINS_DIR, WORKING_DIR), and a
// captain whose crew works for as long as a test says. Without the clones, the tests that need them are skipped.
import { existsSync, writeFileSync } from "node:fs";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
	type Context,
	type Ctx,
	idOf,
	Locate,
	NOT_ASKED,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Machines } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	type PagePerson,
	type TestServer,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { Spaces } from "../contract.ts";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
export const beside = (name: string) => join(ROOT, "..", name);
export const CAPTAINS = process.env.CAPTAINS_DIR ?? beside("pi-captains");
const SIDE = process.env.SIDE_DIR ?? beside("pi-side-fullscreen");
const WORKING = process.env.WORKING_DIR ?? beside("pi-working-sessions");
const missing = [CAPTAINS, WORKING].filter((folder) => !existsSync(join(folder, "plugin.json")));
export const NO_REAL = missing.length === 0 ? false : `not there: ${missing.join(", ")}`;

/** The plugins' folders for a server, and what to do after. */
export async function realPlugins() {
	const at = await mkdtemp(join(tmpdir(), "pi-workspaces-real-"));
	const working = join(at, "pi-working-sessions");
	await cp(WORKING, working, { recursive: true });
	const coding = await readFile(
		join(ROOT, "node_modules/@earendil-works/pi-roam/plugins/coding/contract.web.ts"),
		"utf8",
	);
	// Rama's copy gives rows two buttons through a registry Pi Roam 1.10.0 doesn't have: without it, only those go.
	const whole = coding.includes("CodingRailRowControls");
	if (!whole) {
		const web = join(working, "web.tsx");
		const text = await readFile(web, "utf8");
		const without = text
			.replace("  CodingRailRowControls,\n", "")
			.replace(/ {2}self\.contribute\(CodingRailRowControls, \[[\s\S]*?\n {2}\]\);\n/, "");
		if (without.includes("CodingRailRowControls"))
			throw new Error("Working sessions changed: look at its row controls");
		await writeFile(web, without);
	}
	const side = existsSync(join(SIDE, "plugin.json")) ? [SIDE] : [];
	return { captains: CAPTAINS, side, working, whole, at, remove: () => rm(at, { recursive: true, force: true }) };
}

/** What the tests read of a captain's logbook. */
export type Book = {
	readonly captain: SessionId | null;
	readonly home: WorkspaceId | null;
	readonly issues: readonly { readonly id: number; readonly title: string; readonly status: string }[];
	readonly reports: readonly { readonly session: SessionId; readonly outcome: string; readonly text: string }[];
};
type Work = {
	issue(args: object, ctx: Ctx<PiRoamPrincipal>): Promise<{ readonly id: number }>;
	start(args: object, ctx: Ctx<PiRoamPrincipal>): Promise<{ readonly session: SessionId }>;
	listCrew(
		args: object,
		ctx: Ctx<PiRoamPrincipal>,
	): Promise<readonly { session: SessionId; name: string; state: string }[]>;
};

export async function pi(server: () => TestServer, as: PagePerson, context: Context) {
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => server().host.root(fn, context);
	const asPerson = <T>(who: PagePerson, fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		server().host.root(fn, context, { principal: who });
	const by = { kind: "person", person: as.person } as const;
	const root = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const { LogbookKind } = await import(pathToFileURL(join(CAPTAINS, "contract.ts")).href);
	const modelOf = async (name: string, script: string[]) => {
		const provider = await testModelProvider(server(), { workspace: root, by: as, script, name }, context);
		return { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	};
	const plain = await modelOf("Plain", ["Listo."]);
	const wire = (workspace: WorkspaceId, kind: string, name: string, input: object) =>
		asPerson(as, async (ctx) => {
			const place = withTicks(await ctx.get(Workspace, { workspace }), "make")!;
			return (await place.makeWorkspace({ kind: kind as never, name, input: input as never }, ctx)).workspace;
		});
	const path = (workspace: WorkspaceId) =>
		asServer(async (ctx) => {
			const located = (await ctx.get(Locate, { ...NOT_ASKED, workspace })).located.value;
			return located.kind === "ready" ? located.path.map((row) => row.workspace) : [];
		});
	const answers = (session: SessionId) =>
		asServer(async (ctx) => (await (await ctx.get(SessionControl, { session })).answer({}, ctx)).answers);
	return {
		root,
		plain,
		asServer,
		asPerson,
		modelOf,
		path,
		answers,
		machines: (workspace: WorkspaceId) =>
			asPerson(as, async (ctx) => {
				const watch = await (await ctx.get(Machines, { workspace })).machines.watch(ctx);
				await watch.stop();
				return watch.value.rows;
			}),
		session: async (workspace: WorkspaceId, name: string, model: object = plain) =>
			asServer(async (ctx) => {
				const args = { workspace, name, input: { model } as never, by };
				return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, args, ctx)).workspace);
			}),
		say: (session: SessionId, text: string) =>
			asServer(async (ctx) =>
				(await ctx.get(SessionControl, { session })).send(
					{ text, author: { kind: "person", person: as.person, name: as.name }, requestId: uuidv7() },
					ctx,
				),
			),
		space: (name: string, icon = "home", color = "blue", who = as) =>
			asPerson(who, async (ctx) => (await (await ctx.get(Spaces, {})).create({ name, icon, color }, ctx)).space),
		move: (from: WorkspaceId, workspace: WorkspaceId, to: WorkspaceId, who = as) =>
			asPerson(who, async (ctx) =>
				withTicks(await ctx.get(Workspace, { workspace: from }), "move")!.moveWorkspace({ workspace, to }, ctx),
			),
		/** Root's own name, which nothing here changes. */
		rootName: () => asServer(async (ctx) => (await ctx.get(Workspace, { workspace: root })).info.value.name),
		archive: async (parent: WorkspaceId, workspace: WorkspaceId, archived: boolean) => {
			const once = () =>
				asPerson(as, async (ctx) =>
					withTicks(await ctx.get(Workspace, { workspace: parent }), "move")!.archiveWorkspace(
						{ workspace, archived },
						ctx,
					),
				);
			// Pi refuses while a place just made is still being set up.
			for (let tries = 0; ; tries++) {
				try {
					return await once();
				} catch (error) {
					if (tries > 50 || !String(error).includes("still being made")) throw error;
					await new Promise((done) => setTimeout(done, 100));
				}
			}
		},
		/** A captain made as a person makes one; with a mission it starts by itself, else it waits. */
		captain: async (workspace: WorkspaceId, name: string, model: object = plain, mission = "") => {
			const home = await wire(workspace, "ram4.captains.captain", name, { mission, model });
			const thing = await asServer(async (ctx) => {
				const { list } = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "here" });
				return idOf(LogbookKind, (await until(list, (all) => all.rows.length > 0, ctx)).rows[0]!)!;
			});
			const book = (ready: (book: Book) => boolean = () => true): Promise<Book> =>
				asServer(async (ctx) => {
					const held = await ctx.get(LogbookKind.contract, { workspace: home, thing });
					return until(
						(withTicks(held as never, "read" as never) as never as { book: never }).book,
						ready as never,
						ctx,
					);
				});
			const { captain } = await book((now) => now.captain !== null);
			return {
				home,
				session: captain!,
				book,
				/** Acts as the captain's own agent. */
				lead: <T>(fn: (work: Work, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
					server().host.root(
						async (ctx) => {
							const held = await ctx.get(LogbookKind.contract, { workspace: captain!, thing });
							return fn(withTicks(held as never, "work" as never) as never as Work, ctx);
						},
						context,
						{ principal: { kind: "worker", session: captain! } },
					),
			};
		},
	};
}

/** A model whose first turn works until `done()`, then answers `says`. */
export function busyUntil(folder: string, name: string, says: string) {
	const sign = join(folder, `done-${name}`);
	return {
		script: [callAnswer("bash", { command: `while [ ! -e "${sign}" ]; do sleep 0.2; done` }), says],
		done: () => writeFileSync(sign, ""),
	};
}
