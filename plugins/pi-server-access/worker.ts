// On a session's worker: whose each program it starts is, so that what is let loose can still be found; and no asking
// for the one role that would undo a cut.
import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { chord, defineExtension, hook, ToolTask, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { Asking, MARK } from "./contract.ts";
import { accessPlugin } from "./plugin.ts";

const ASK = "pi__things__workspace__ask_elevation";

const GATE = hook(ToolTask, {
	beforeTool: async (call, _api, context) => {
		if (call.name !== ASK) return undefined;
		const { workspace } = call.arguments as { workspace?: unknown };
		const may = await chord(
			async (ctx) => (await ctx.get(Asking, {})).may({ workspace: String(workspace ?? "") }, ctx),
			context,
			// Without this plugin's server nobody is cut by it either, and a person still has to say yes.
		).catch(() => true);
		return may
			? undefined
			: {
					block: "A person took this session's use of Pi's machine back, so it can't ask for Admin of all of Pi. If the work needs it, say so in your answer.",
				};
	},
});

export default defineFacet((host) => {
	contribute(host, accessPlugin.id("agent"), (self) => {
		const runtime = self.registry(WorkerRuntime);
		self.contribute(HarnessPlugins, [defineExtension({ name: accessPlugin.id("gate"), hooks: [GATE] })]);
		self.onLive(async (ctx) => {
			process.env[MARK] = runtime.value.session;
			ctx.abortSignal?.addEventListener("abort", () => delete process.env[MARK], { once: true });
		});
	});
});
