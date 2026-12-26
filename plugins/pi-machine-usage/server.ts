// Which machines a person sees at a place, and how each one is.
import {
	type Admission,
	type AdmitSelf,
	allow,
	type Ctx,
	constant,
	contribute,
	defineFacet,
	deny,
	type Host,
	invalid,
	type PiRoamPrincipal,
	type Watchable,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, Machines } from "@earendil-works/pi-roam/v1/environments";
import { callerOfPrincipal, givesTo, ServerRuntime, serveSelections, Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, type MachineKeep, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { Usage } from "./contract.ts";
import { Monitor } from "./monitor.ts";
import { usagePlugin } from "./plugin.ts";
import { Working, workingOn } from "./sessions.ts";

type Root = Ctx<PiRoamPrincipal>;
type Server = { readonly host: Pick<Host<PiRoamPrincipal>, "root">; readonly keep: MachineKeep };

export default defineFacet((host) => {
	serveSelections(host, [Working]);
	let server: (() => Server) | undefined;
	const now = () => {
		if (server === undefined) throw invalid("args", "machine usage: still starting");
		return server();
	};
	// One for the whole server: a machine is measured once, whoever looks and from however many pages.
	const monitor = new Monitor(
		async (workspace, machine, context) => {
			const { host, keep } = now();
			return host.root(
				async (root: Root) => reachMachine(await root.get(Things, {}), keep, workspace, machine, root),
				context,
			);
		},
		(line) => console.info(`${new Date().toISOString()} machine usage: ${line}`),
	);
	contribute(host, usagePlugin.id("server"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const connections = self.registry(MachineConnections);
		server = () => ({ host: runtime.value.host, keep: connections.value });
		self.open(
			async () => undefined,
			() => monitor.close(),
		);
	});

	host.serve(
		Usage,
		({ workspace }, principal, _admitted, self) => {
			const machines = self.get(Machines, { workspace });
			// Those it only knows the name of tell it nothing.
			const seen = self.derive([machines.machines], ([{ rows }]) =>
				rows.flatMap(({ machine, name, access }) => (access === "none" ? [] : [{ machine, name }])),
			);
			const told = self.writable(0);
			self.onLive(async (ctx) => {
				const looker = {};
				const stop = monitor.listen(() => told.set(told.value + 1));
				ctx.abortSignal?.addEventListener(
					"abort",
					() => {
						stop();
						monitor.look(looker, workspace, []);
					},
					{ once: true },
				);
				const look = (rows: readonly { readonly machine: MachineId }[]) => {
					if (ctx.abortSignal?.aborted) return;
					monitor.look(
						looker,
						workspace,
						rows.map(({ machine }) => machine),
					);
				};
				const watch = await seen.watch(ctx);
				look(watch.value);
				watch.start(async (call) => {
					if (call.kind === "value") look(call.value);
				});
			});
			const mine = (machine: MachineId) => {
				if (!seen.value.some((each) => each.machine === machine))
					throw invalid("args", "machine usage: no such machine here");
			};
			return {
				machines: self.derive([seen, told], ([rows]) =>
					rows.map((row) => ({ ...row, ...monitor.view(row.machine) })),
				),
				hour: async ({ machine }) => {
					mine(machine);
					return monitor.hour(machine);
				},
				sessions: async ({ machine }, ctx) => {
					mine(machine);
					return now().host.root((root) => workingOn(workspace, machine, root, principal), ctx, { principal });
				},
			};
		},
		{ admit: admitPerson },
	);
});

const HERE: Admission<Record<string, never>> = allow({});
const NOT_HERE: Admission<never> = deny("machine usage: people of this place only");

/** People let in at a place. Not at a session: who was invited to one conversation is a guest, not of this Pi. */
function admitPerson(
	{ workspace }: { readonly workspace: WorkspaceId },
	principal: PiRoamPrincipal,
	self: AdmitSelf,
): Watchable<Admission<Record<string, never>>> {
	if (principal.kind !== "person") return constant(NOT_HERE);
	const answers = givesTo(self, workspace, callerOfPrincipal(principal));
	return self.derive([answers], ([answers]) =>
		// Only a session has an agent of its own among what it gives.
		Object.hasOwn(answers, workspace) && !Object.values(answers).some(({ kind }) => kind === AgentKind.name)
			? HERE
			: NOT_HERE,
	);
}
