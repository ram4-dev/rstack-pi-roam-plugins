import { agentTool, defineFacet, obj, opt, Workspace, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	getThingWith,
	MAKER_NOTE,
	thingHarness,
	WORKSPACE_FROM,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { BalancerKind, MachinesNow, OPEN, Opened, WANTED } from "./contract.ts";

const ASKED =
	"`role`: `worker`, `verifier`, `validation` or `architect` (takes no place); `repo` (`owner/name`) and `complexity`: " +
	"for the owner's exceptions by repo; `workerMachine`: for a verifier, where its worker ran (an id or a name)";

export default defineFacet((_host, self) => {
	thingHarness(self, BalancerKind, (things) => {
		const thing = things.at(-1)?.thing;
		if (thing === undefined) return {};
		return {
			description: "Open a session on the machine with room for it, and see the machines.",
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
						`nothing made: there is no queue, so try later or tell your owner. ${MAKER_NOTE}`,
					parameters: obj(OPEN),
					structuredOutputSchema: Opened,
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
						`to 30 s ago, and \`why\` it takes nothing now (\`null\`: it can). For what you want to open, optional: ${ASKED}. Answers ` +
						"`{ file, machines }`: `file`, rstack's dispatch.json, which decides the rules where there is one: its path, " +
						"`status` (`invalid` or `missing`: what it said last holds, and `problem` says why) and `unmatched`, its " +
						"names no single machine here has.",
					parameters: obj({ workspace: opt(WorkspaceId), ...WANTED }),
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
			],
		};
	});
});
