// A real Pi Roam server with the Collies plugin as it was at one commit, and collies on it with the memory a case gives.
// What the model gets, and what its tools do, is all the plugin's and Pi Roam's own: nothing here imitates them.

import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { ids, owner as machineOwner, ROOT_CONVERSATION, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { pluginFolder } from "../../plugins/pi-captains/test/old-code.ts";
import type { Memory, Message, Page } from "./types.ts";

type Contract = typeof import("../../plugins/pi-captains/contract.ts");
type Root = Ctx<PiRoamPrincipal>;

/** Who owns the collies of the cases. */
const OWNER = "Nora";
const PROVIDER = fileURLToPath(new URL("./provider/", import.meta.url));

/**
 * `commit`: the plugin as it was then; none: as it is in this clone, with what is not committed. `change`: made to that
 * copy before it is loaded.
 */
export async function openWorld(work: string, commit: string | undefined, change?: (folder: string) => void) {
	const code = pluginFolder(work);
	if (commit === undefined) code.putNew();
	else code.putOld(commit);
	change?.(code.folder);
	const { Captain, LogbookKind } = (await import(
		pathToFileURL(join(code.folder, "contract.ts")).href
	)) as unknown as Contract;
	const t = await testServer({ plugins: [code.folder, PROVIDER], idleMs: 15_000 }, context);
	const owner = await machineOwner(t, context);
	const by = { kind: "person", person: owner.person } as const;
	const root = <T>(fn: (ctx: Root) => Promise<T>) => t.host.root(fn, context);

	/** A collie whose requests go to `url`, once it is on board and has `memory`. */
	async function collie(name: string, url: string, memory: Memory) {
		const { EvalModelProvider } = await import("./provider/contract.ts");
		const home = await root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const { thing } = await makeThing(things, EvalModelProvider, { workspace: pi, name, input: { url }, by }, ctx);
			const model = {
				provider: thing as unknown as ProviderId,
				model: ids.model("eval-1"),
				thinking: "off",
			} as const;
			// The mission comes after it is on board: with one, the collie starts on it by itself.
			const input = { model };
			return (await makeWorkspace(things, Captain, { workspace: pi, name, input, by }, ctx)).workspace;
		});
		const thing = await root(async (ctx) => {
			const { list } = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
			const { rows } = await until(list, (all) => all.rows.length > 0, within("the logbook", ctx));
			return idOf(LogbookKind, rows[0]!)!;
		});
		const book = (ctx: Root, workspace = home) => ctx.get(LogbookKind.contract, { workspace, thing });
		const bookNow = () =>
			root(async (ctx) =>
				until(
					withTicks(await book(ctx), "read")!.book,
					({ captain }) => captain !== null,
					within("the collie", ctx),
				),
			);
		const session = (await bookNow()).captain as SessionId;
		/** Acts as the collie itself, as its tools do. */
		const lead = <T>(fn: (held: Held, ctx: Root) => Promise<T>) =>
			t.host.root(
				async (ctx) => fn(withTicks(await book(ctx, session as never), "work") as unknown as Held, ctx),
				context,
				{
					principal: { kind: "worker", session },
				},
			);
		const agent = async (ctx: Root) => {
			const { list } = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
			const { rows } = await until(list, (all) => all.rows.length > 0, within("its agent", ctx));
			const held = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
			return withTicks(held, "configure")!;
		};
		// No folder and no machine: it can't run commands on this one, nor find the cases' answers in its files.
		await root(async (ctx) => (await agent(ctx)).moveLocation({ location: null }, ctx));
		await root(async (ctx) => {
			const held = withTicks(await book(ctx), "edit") as unknown as Held;
			await held.setFile({ file: "mission", text: memory.mission }, ctx);
			await held.setFile({ file: "rules", text: memory.rules }, ctx);
		});
		if ("notes" in memory) {
			if (memory.notes !== "") await lead((held, ctx) => held.write({ file: "notes", text: memory.notes }, ctx));
		} else
			for (const { name: page, text, about, when, source, pin } of memory.pages) {
				const asked = {
					page,
					text,
					...(about === undefined ? {} : { about }),
					...(when === undefined ? {} : { when }),
				};
				const saved = await lead((held, ctx) => held.putPage({ ...asked, ...(source ? { source } : {}) }, ctx));
				if (saved.kind !== "saved") throw new Error(`the page ${page} was not saved`);
				if (pin) await lead((held, ctx) => held.editPage({ page, pin: true }, ctx));
			}

		for (const [n, { title, description }] of (memory.issues ?? []).entries())
			await lead((held, ctx) => held.track({ title, description, call: `issue ${n}` }, ctx));

		const conversation = (ctx: Root) => ctx.get(AgentConversation, { session, conversation: ROOT_CONVERSATION });
		let asked = 0;
		const answers = () =>
			root(async (ctx) => (await ctx.get(SessionControl, { session })).answer({ entries: 100 }, ctx));

		return {
			session,
			/** Its collie "used" these pages, as after reading them. */
			readBefore: (pages: string[]) => lead((held, ctx) => held.readPages({ pages }, ctx)),
			/** Sends `text` and waits until the collie answered: its answer. */
			async ask({ from, text }: Message, ms: number): Promise<string> {
				const before = (await answers()).answers.length;
				// Any other agent is a session of its flock, a real one that never ends its first run: so it can be answered.
				const other =
					from === "owner"
						? undefined
						: (
								await lead((held, ctx) =>
									held.start({ name: from, brief: "Trabajo en curso.", call: "case" }, ctx),
								)
							).session;
				await root(async (ctx) => {
					const control = await ctx.get(SessionControl, { session });
					const author =
						other === undefined
							? ({ kind: "person", person: owner.person, name: OWNER } as const)
							: ({ kind: "agent", session: other, name: from } as const);
					await control.send({ text, author, requestId: String(++asked) }, ctx);
				});
				for (const end = Date.now() + ms; Date.now() < end; ) {
					const now = await answers();
					if (now.state === "idle" && now.answers.length > before) return now.answers.at(-1)!.text;
					await new Promise((resolve) => setTimeout(resolve, 150));
				}
				throw new Error("no answer in time");
			},
			/** Its conversation begins a new context, all of the earlier one summed up, as when it got too long. */
			async compact(): Promise<void> {
				await root(async (ctx) => {
					const compaction = { keepRecentTokens: 1 };
					await (await agent(ctx)).setCompaction({ conversation: ROOT_CONVERSATION, compaction }, ctx);
				});
				await root(async (ctx) => withTicks(await conversation(ctx), "configure")!.compact({}, ctx));
			},
			/** Its memory now: the text of old, or the pages. */
			async memory(): Promise<Memory> {
				const { mission, rules, notes, issues: all } = await bookNow();
				const issues: { title: string; description: string }[] = [];
				for (const { id, title, status } of all)
					if (status !== "done") {
						const { description = "" } = await lead((held, ctx) => held.track({ id, call: `read ${id}` }, ctx));
						issues.push({ title, description });
					}
				if ("notes" in memory) return { mission, rules, issues, notes };
				const names = await root(async (ctx) => {
					const held = withTicks(await book(ctx), "read") as unknown as Held;
					return (await until(held.wiki, () => true, ctx)).pages.map((page) => page.name);
				});
				const pages: Page[] = [];
				for (const name of names) {
					const [page] = (
						await root(async (ctx) =>
							(withTicks(await book(ctx), "edit") as unknown as Held).readPages({ pages: [name] }, ctx),
						)
					).pages;
					if (page === undefined) continue;
					const { text, about, when, sources, pinned } = page;
					pages.push({
						name,
						text,
						about,
						when,
						...(sources[0] ? { source: sources[0] } : {}),
						...(pinned ? { pin: true } : {}),
					});
				}
				return { mission, rules, issues, pages };
			},
			/** Puts it and its flock away, so its workers stop. */
			close: () =>
				root(async (ctx) => {
					const pi = await (await ctx.get(Things, {})).pi({}, ctx);
					const place = withTicks(await ctx.get(Workspace, { workspace: pi }), "move")!;
					await place.archiveWorkspace({ workspace: home, archived: true }, ctx);
				}),
			/** The tool calls its scripts made, in order, as Pi Roam recorded them. */
			calls: () =>
				root(async (ctx): Promise<{ name: string; args: string }[]> => {
					const { items } = await withTicks(await conversation(ctx), "read")!.entries(
						{ limit: 100, order: "ascending" },
						ctx,
					);
					type Entry = { model?: { details?: { calls?: { name: string; args: string }[] } }[] };
					return (items as Entry[])
						.flatMap(({ model }) => model ?? [])
						.flatMap(({ details }) => details?.calls ?? []);
				}),
		};
	}
	return { collie, errors: () => t.errors, close: () => t.close(context) };
}
export type World = Awaited<ReturnType<typeof openWorld>>;

/** The logbook's members used here, of both versions. */
type Held = {
	readonly wiki: Parameters<typeof until<{ pages: readonly { name: string }[] }>>[0];
	setFile(asked: { file: string; text: string }, ctx: Root): Promise<null>;
	write(asked: { file: string; text: string }, ctx: Root): Promise<unknown>;
	track(asked: object, ctx: Root): Promise<{ description?: string }>;
	start(asked: { name: string; brief: string; call: string }, ctx: Root): Promise<{ session: SessionId }>;
	putPage(asked: object, ctx: Root): Promise<{ kind: string }>;
	editPage(asked: object, ctx: Root): Promise<{ kind: string }>;
	readPages(
		asked: { pages: string[] },
		ctx: Root,
	): Promise<{
		pages: readonly { text: string; about: string; when: string; sources: readonly string[]; pinned: boolean }[];
	}>;
};
