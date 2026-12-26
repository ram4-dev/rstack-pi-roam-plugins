import { agentTool, arr, defineFacet, lit, obj, opt, str, Workspace, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	getThingWith,
	MAKER_NOTE,
	thingHarness,
	WORKSPACE_FROM,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { BalancerKind, BUSY, MachinesNow, OPEN_NOW, OpenedNow, WANTED_NOW, Waiting } from "./contract.ts";

/** The rule as written; `machine` as asked. */
const MACHINE_BUSY = { machine: str({ min: 1, max: 200 }), ...BUSY };

const ASKED =
	"`role`: `worker`, `verifier`, `validation` or `architect` (takes no place); `repo` (`owner/name`) and `complexity`: " +
	"for the owner's exceptions by repo; `workerMachine`: for a verifier, where its worker ran (an id or a name); " +
	"`ramGb`: what its work will need, in GB, when that is much (a big build): only a machine it fits in, and kept for it";

export default defineFacet((_host, self) => {
	thingHarness(self, BalancerKind, (things) => {
		const thing = things.at(-1)?.thing;
		if (thing === undefined) return {};
		return {
			description:
				"Open a session on the machine with room for it, see the machines, and say when one is too busy to use.",
			tools: [
				defineTool({
					name: agentTool(BalancerKind.name, "open"),
					description:
						`Makes a session in a workspace (${WORKSPACE_FROM}) as ${agentTool("pi.sessions.session", "make")} does, on the ` +
						"best machine that can take it now: those the owner let in and you may use there, by priority, then the " +
						`freest. All optional: ${ASKED}; \`machine\` (an id or a name): only that one, the rules still hold; ` +
						"`folder`: a full path the machine must have (left out: a new empty one); `model` and `shared` as in " +
						"`make`. Prefer it to `make` unless the machine is settled. Its own agents wait for a message. Answers " +
						'`{ opened: "yes", session, machine, folder, why, discarded }`, or `{ opened: "no", why, discarded }` with ' +
						"nothing made: no machine may ever take it. Where they only lack room now it waits, and answers " +
						'`{ opened: "queued", id, place, why, discarded }`: go on with other work, it opens by itself and you get a ' +
						"message then, or when it can't open or a day went by. Don't ask again for the same one. `priority`: `high` " +
						"goes before the others, only for what your owner said is urgent; `queue: false`: no waiting, `no` at once. " +
						MAKER_NOTE,
					parameters: obj(OPEN_NOW),
					structuredOutputSchema: OpenedNow,
					execute: async (args, _api, context) =>
						answered(
							await chord(
								async (ctx) => (await getThingWith(BalancerKind, thing, "use", ctx)).open(args, ctx),
								context,
							),
						),
				}),
				defineTool({
					name: agentTool(BalancerKind.name, "machines"),
					description:
						"Lists the machines you may use in your session, or at `workspace` (" +
						`${agentTool(Workspace.name, "workspaces")}): the owner's rule for each, \`sessions\` taking a place ` +
						"(working, waiting for an answer or being opened; one that ended its turn takes none), what it had free up " +
						`to 30 s ago, \`busy\`: when it is skipped for being busy (${agentTool(BalancerKind.name, "set_busy")}; any one is enough, empty: no such rule), and \`why\` it takes nothing now (\`null\`: it can). For what you want to open, optional: ${ASKED}. Answers ` +
						"`{ file, machines }`: `file`, rstack's dispatch.json, which decides the rules where there is one: its path, " +
						"`status` (`invalid` or `missing`: what it said last holds, and `problem` says why) and `unmatched`, its " +
						"names no single machine here has.",
					parameters: obj({ workspace: opt(WorkspaceId), ...WANTED_NOW }),
					structuredOutputSchema: MachinesNow,
					replay: "safe",
					execute: async (args, _api, context) =>
						answered(
							await chord(
								async (ctx) => (await getThingWith(BalancerKind, thing, "use", ctx)).machines(args, ctx),
								context,
							),
						),
				}),
				defineTool({
					name: agentTool(BalancerKind.name, "waiting"),
					description:
						"Lists the sessions you asked for that wait for a machine, the next one first: `place` among all that " +
						"wait, `why`, since when (`at`), and `opening` once it has its machine.",
					parameters: obj({}),
					structuredOutputSchema: arr(Waiting),
					replay: "safe",
					execute: async (_args, _api, context) =>
						answered(
							await chord(
								async (ctx) => [
									...(await (await getThingWith(BalancerKind, thing, "use", ctx)).myWaiting({}, ctx)),
								],
								context,
							),
						),
				}),
				defineTool({
					name: agentTool(BalancerKind.name, "cancel_waiting"),
					description:
						"Takes a session you asked for out of the queue (`id` from `open` or `waiting`): it isn't opened.",
					parameters: obj({ id: str({ min: 1, max: 300 }) }),
					structuredOutputSchema: obj({ done: lit(true) }),
					execute: async (args, _api, context) =>
						answered(
							await chord(async (ctx) => {
								await (await getThingWith(BalancerKind, thing, "use", ctx)).cancelWaiting(args, ctx);
								return { done: true as const };
							}, context),
						),
				}),
				defineTool({
					name: agentTool(BalancerKind.name, "set_busy"),
					description:
						"Sets when a machine is skipped for being busy, for every session opened from now on, people's too. Only " +
						"when a person asked for it. `machine`: an id or a name, of those " +
						`${agentTool(BalancerKind.name, "machines")} lists; \`cpuPercent\`: more CPU in use than this, in percent; ` +
						"`ramGb`: less RAM available than this, in GB. It is skipped only while all that is set holds at once; " +
						"`null`: that one doesn't count; both `null` takes the rule away. It replaces the rule the machine had. " +
						"Its other settings are people's alone. Answers the rule written.",
					parameters: obj(MACHINE_BUSY),
					structuredOutputSchema: obj(MACHINE_BUSY),
					execute: async ({ machine, ...when }, _api, context) =>
						answered(
							await chord(async (ctx) => {
								await (await getThingWith(BalancerKind, thing, "use", ctx)).setBusy({ machine, when }, ctx);
								return { machine, ...when };
							}, context),
						),
				}),
			],
		};
	});
});
