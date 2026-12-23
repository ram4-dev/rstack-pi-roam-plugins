// The spaces on the server: the hub opens with this plugin's app and a space with the coding app (see contract.ts); a
// space's look is a fixed thing's value, published as its row's summary.
import { defineFacet, obj, str, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { serveSelections, setRowFacts, Things, thingServer, workspaceServer } from "@earendil-works/pi-roam/v1/server";
import { Asking, Hub, LookKind, Space, WorkspacesApp } from "./contract.ts";
import { workspacesPlugin } from "./plugin.ts";
import { serveMain, serveSpaces } from "./spaces-server.ts";

const Look = workspacesPlugin.thingValue(LookKind, "value", {
	version: 1,
	schema: obj({ icon: str(), color: str(), space: str() }),
	empty: { icon: "home", color: "blue", space: "" },
});

export default defineFacet((host) => {
	serveSelections(host, [Asking]);
	serveSpaces(host);
	serveMain(host);
	workspaceServer(host, Hub, { making: async () => ({ opensWith: { kind: "app", app: WorkspacesApp } }) });
	workspaceServer(host, Space, {
		making: async ({ input }) => ({
			opensWith: { kind: "app", app: CodingApp },
			things: [{ kind: LookKind, name: "Look", input, fixed: true }],
		}),
	});
	thingServer(host, LookKind, {
		values: [Look],
		implement: ({ thing, self }) => {
			const value = Look.at(self, thing);
			const things = self.get(Things, {});
			return {
				icon: () => self.derive([value.value], ([{ icon }]) => icon),
				color: () => self.derive([value.value], ([{ color }]) => color),
				set: async (look, ctx) => {
					let space = "";
					await value.update((was) => {
						space = was.space;
						return { ...was, ...look };
					}, ctx);
					return setRowFacts(things, Space, { row: space as WorkspaceId, summary: look }, ctx);
				},
			};
		},
		making: async ({ thing, workspace, input }, ctx) => {
			await Look.start(thing, { icon: input.icon ?? "home", color: input.color ?? "blue", space: workspace }, ctx);
		},
		// After the commit: the space's row exists now.
		made: async ({ workspace, input }, ctx) => {
			const summary = { icon: input.icon ?? "home", color: input.color ?? "blue" };
			await setRowFacts(await ctx.get(Things, {}), Space, { row: workspace, summary }, ctx);
		},
	});
});
