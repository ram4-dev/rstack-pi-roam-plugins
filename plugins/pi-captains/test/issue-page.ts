// What the browser tests of issues share: a page on a Pi of its own, showing a captain whose crew answers by a script.
import { mkdir } from "node:fs/promises";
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
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import {
	ids,
	openPage,
	owner,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { type Book, Captain, type CaptainInput, LogbookKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/**
 * Opens a captain named Mobile at `viewport`, once it is on board; `script`: the answers of its sessions' model;
 * `beside`: the folders of other plugins.
 */
export async function captainPage(
	viewport: Viewport,
	script: string[],
	made: CaptainInput = {},
	beside: readonly string[] = [],
) {
	await mkdir(SHOTS, { recursive: true });
	const page = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER, ...beside], as: owner, viewport }, context);
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => page.server.host.root(fn, context);
	try {
		const home = await asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const provider = await testModelProvider(page.server, { workspace: pi, by: page.as, script }, context);
			const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
			const by = { kind: "person", person: page.as.person } as const;
			const input = { mission: "", model, ...made };
			return (await makeWorkspace(things, Captain, { workspace: pi, name: "Mobile", input, by }, ctx)).workspace;
		});
		const logbook = await asServer(async (ctx) => {
			const list = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
			const { rows } = await until(list.list, (all) => all.rows.length > 0, ctx);
			return idOf(LogbookKind, rows[0]!)!;
		});
		const held = (workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>) =>
			ctx.get(LogbookKind.contract, { workspace, thing: logbook });
		const bookWhen = (ready: (book: Book) => boolean) =>
			asServer(async (ctx) => until(withTicks(await held(home, ctx), "read")!.book, ready, ctx));
		const captain = (await bookWhen((book) => book.captain !== null)).captain as SessionId;
		type Work = NonNullable<ReturnType<typeof workOf>>;
		const workOf = (thing: Awaited<ReturnType<typeof held>>) => withTicks(thing, "work");
		return {
			...page,
			home,
			captain,
			bookWhen,
			/** Acts on the logbook as the captain. */
			lead: <T>(fn: (book: Work, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
				page.server.host.root(async (ctx) => fn(workOf(await held(captain, ctx))!, ctx), context, {
					principal: { kind: "worker", session: captain },
				}),
			/** Lets the captain lead `limit` sessions at once. */
			limit: (limit: number) =>
				asServer(async (ctx) => withTicks(await held(home, ctx), "edit")!.setLimit({ limit }, ctx)),
			show: () => page.open(`/at/w/${home}?app=${CodingApp}`),
			shot: (name: string) => page.browser.screenshot(join(SHOTS, `issues-${name}.png`)),
		};
	} catch (error) {
		await page.close(context);
		throw error;
	}
}
