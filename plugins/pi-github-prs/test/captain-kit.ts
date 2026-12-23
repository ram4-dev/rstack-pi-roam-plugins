// A real captain (the Captains plugin, from the folder CAPTAINS names) beside this plugin, on a Pi of its own.
import { pathToFileURL } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { ids, type OpenedPage, testModelProvider } from "@earendil-works/pi-roam/v1/testing";

/** The Captains plugin's folder; none: the tests of both together are skipped. */
export const CAPTAINS = process.env.CAPTAINS;
/** Other plugins to run beside, their folders separated by `:`. */
export const BESIDE = process.env.PLUGINS_BESIDE?.split(":") ?? [];

/** A captain that answers by `script`: its place. */
export async function makeCaptain(page: OpenedPage, script: string[]) {
	const contract = await import(pathToFileURL(`${CAPTAINS}/contract.ts`).href);
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => page.server.host.root(fn, context);
	const home = await asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const provider = await testModelProvider(page.server, { workspace: pi, by: page.as, script }, context);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const by = { kind: "person", person: page.as.person } as const;
		const input = { mission: "Mirá https://github.com/octocat/example/pull/127 y contame.", model };
		const args = { workspace: pi, name: "Mobile", input, by };
		return (await makeWorkspace(things, contract.Captain, args as never, ctx)).workspace as unknown as WorkspaceId;
	});
	return home;
}
