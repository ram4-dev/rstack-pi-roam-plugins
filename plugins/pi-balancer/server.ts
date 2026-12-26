import {
	BACKGROUND_CONTEXT,
	bool,
	type Context,
	type Ctx,
	contribute,
	defineFacet,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	reportError,
	sessionOf,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, serveSelections, thingServer } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { type AutomationPlacer, AutomationPlacers } from "./automations.ts";
import { CrewPlacers } from "./captains.ts";
import {
	BalancerKind,
	BusyRules,
	Config,
	type ConfigV1,
	type Discarded,
	type MachinesNow,
	NEW_MACHINE,
	NO_CONFIG,
	REPO_PATTERN,
} from "./contract.ts";
import { dispatchPath } from "./dispatch.ts";
import { fileOf, follow, refresh } from "./file.ts";
import type { Server } from "./gauge.ts";
import { ErrandPlacers } from "./inbox.contract.ts";
import { configToV1, fromV1, ruleToV1 } from "./limits.ts";
import { Placer, settingsNow, withChanges } from "./placer.ts";
import { balancerPlugin } from "./plugin.ts";
import { SPREAD_MS, startOn } from "./spread.ts";
import { BalancerStore, serveStore } from "./store.ts";
import { BusySessions } from "./taken.ts";

type Root = Ctx<PiRoamPrincipal>;

const Configs = balancerPlugin.thingValue(BalancerKind, "config", {
	version: 2,
	schema: Config,
	empty: NO_CONFIG,
	migrate: (old) => fromV1(old as ConfigV1),
});

/** On from the start: it does nothing until a machine is let in or excluded. */
const Spreads = balancerPlugin.thingValue(BalancerKind, "spread", { version: 1, schema: bool(), empty: true });

const Busies = balancerPlugin.thingValue(BalancerKind, "busy", { version: 1, schema: BusyRules, empty: {} });

/** Holders of 0.1's. */
const BEFORE_AUTO = {
	state: { config: configToV1 },
	methods: {
		setMachine: { args: <T>(args: T): T => args },
		previewImport: "refuse" as const,
		applyImport: "refuse" as const,
		machines: {
			result: ({ machines }: MachinesNow) =>
				machines.map(({ limit: _limit, busy: _busy, rule, measured, ...row }) => {
					if (measured === null) return { ...row, rule: ruleToV1(rule), measured };
					const { loadPerCore: _load, cpuWaitPercent: _waited, ...before } = measured;
					return { ...row, rule: ruleToV1(rule), measured: before };
				}),
		},
	},
};

/** Holders of versions 3 to 5: their machines come without `busy`. */
const withoutBusy = ({ file, machines }: MachinesNow) => ({
	file,
	machines: machines.map(({ busy: _busy, ...row }) => row),
});
const BEFORE_AGENTS_BUSY = { methods: { machines: { result: withoutBusy } } };

export default defineFacet((host) => {
	serveStore(host);
	serveSelections(host, [BusySessions]);
	// One for the whole server: its line is what keeps two choices apart.
	let server: (() => Server) | undefined;
	const placer = new Placer(() => {
		if (server === undefined) throw invalid("args", "balancer: still starting");
		return server();
	});
	contribute(host, balancerPlugin.id("server"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const connections = self.registry(MachineConnections);
		server = () => ({ host: runtime.value.host, keep: connections.value, home: runtime.value.home });
		const reread = (context: Context) =>
			runtime.value.host
				.root((root) => refresh(runtime.value.home, root), context)
				.catch((error: unknown) => reportError("balancer: dispatch.json was not read", error, context));
		self.open(
			async () => follow(runtime.value.home, () => void reread(BACKGROUND_CONTEXT)),
			(stop) => stop(),
		);
		// Once, as the server starts: a Pi restored on another machine says so in its Settings before it is used.
		let asked = false;
		self.on(connections, async (_change, ctx) => {
			if (asked) return;
			asked = true;
			await runtime.value.host
				.root((root) => placer.confirm(root), ctx)
				.catch((error: unknown) => reportError("balancer: the machines were not asked who they are", error, ctx));
		});
		self.contribute(SessionRemoved, async (session, ctx) => {
			await (await ctx.get(BalancerStore, {})).forget({ session }, ctx);
		});
		/** Whether a machine was ever let in or excluded, or rstack's file says. */
		const isSetUp = async (root: Root) => {
			await refresh(runtime.value.home, root);
			const { config, file } = await settingsNow(root);
			return file !== null || Object.keys(config.machines).length > 0;
		};
		let spreading = false;
		const spread = async () => {
			// A slow machine holds up one look, not the next ones too.
			if (spreading) return;
			spreading = true;
			try {
				await runtime.value.host.root(async (root) => {
					if (!(await isSetUp(root)) || !(await settingsNow(root)).spread) return;
					const machine = await placer.start(root);
					// Switched off meanwhile: that put it back, and stays.
					if ((await settingsNow(root)).spread) await startOn(machine, root);
				}, BACKGROUND_CONTEXT);
			} catch (error) {
				reportError("balancer: where new sessions start was not chosen", error, BACKGROUND_CONTEXT);
			} finally {
				spreading = false;
			}
		};
		self.open(
			async () => {
				const first = setTimeout(() => void spread(), 5_000);
				const every = setInterval(() => void spread(), SPREAD_MS);
				return () => {
					clearTimeout(first);
					clearInterval(every);
				};
			},
			(stop) => stop(),
		);
		self.contribute(CrewPlacers, {
			place: async ({ home, owner, captain, ...asked }, make, root) => {
				// Never set up: Captains goes on as without it.
				if (!(await isSetUp(root))) return null;
				await placer.lead(captain, root);
				const asker = { principal: { kind: "person", person: owner, name: "" }, workspace: home } as const;
				const placed = await placer.place(asker, asked, make, root);
				if (placed.opened) return placed;
				throw forbidden(`balancer: ${placed.why}, so nothing was opened${othersOf(placed.discarded)}`);
			},
		});
		const forPerson: AutomationPlacer = {
			place: async ({ home, owner, usual }, make, root) => {
				if (!(await isSetUp(root))) return null;
				const asker = { principal: { kind: "person", person: owner, name: "" }, workspace: home } as const;
				const placed = await placer.place(asker, { usual }, make, root);
				return placed.opened ? { session: placed.session } : `${placed.why}${othersOf(placed.discarded)}`;
			},
		};
		self.contribute(AutomationPlacers, forPerson);
		self.contribute(ErrandPlacers, forPerson);
	});
	thingServer(host, BalancerKind, {
		values: [Configs, Spreads, Busies],
		accepts: {
			1: BEFORE_AUTO,
			2: BEFORE_AUTO,
			3: BEFORE_AGENTS_BUSY,
			4: BEFORE_AGENTS_BUSY,
			5: { methods: { ...BEFORE_AGENTS_BUSY.methods, setBusy: { args: <T>(args: T): T => args } } },
		},
		implement: ({ thing, caller, self }) => {
			const value = Configs.at(self, thing);
			const spread = Spreads.at(self, thing);
			const busy = Busies.at(self, thing);
			const store = self.get(BalancerStore, {});
			const changes = self.liveQuery(store.changes.all, {}, { first: 200 });
			const hardware = self.liveQuery(store.hardware.all, {}, { first: 200 });
			const config = self.derive([value.value, changes], ([config, { rows }]) => withChanges(config, rows));
			const files = self.liveQuery(store.file.all, {}, { first: 1 });
			const file = self.derive([files], ([{ rows }]) => fileOf(rows));
			/** With a file, what it says is changed there. */
			const byHand = () => {
				if (file.value !== null) throw invalid("args", `balancer: set in ${file.value.path}: change it there`);
			};
			const runtime = self.registry(ServerRuntime);
			const asServer = <T>(fn: (root: Root) => Promise<T>, ctx: Root): Promise<T> =>
				runtime.value.host.root(fn, ctx) as Promise<T>;
			const principal = (): PiRoamPrincipal => {
				if (caller.kind !== "agent") throw forbidden("balancer: only a session's agents ask for this");
				return { kind: "worker", session: caller.session };
			};
			return {
				config: () => config,
				changed: () => self.derive([changes], ([{ rows }]) => [...rows]),
				hardware: () => self.derive([hardware], ([{ rows }]) => [...rows]),
				file: () => file,
				spread: () => spread.value,
				busy: () => busy.value,
				setMachine: async ({ machine, rule }, ctx) => {
					const { receives, roles, maxSessions, minRamGb, minDiskGb } = rule;
					if (receives === "on" || [roles, maxSessions, minRamGb, minDiskGb].some((each) => each !== undefined))
						byHand();
					await value.update((config) => {
						config.machines[machine] = { ...(config.machines[machine] ?? NEW_MACHINE), ...rule };
						return config;
					}, ctx);
					// Last: cut off before it, the machine stays off.
					if (rule.receives !== undefined) await store.settle({ machines: [machine] }, ctx);
					// One just let in tells what it is made of, so its automatic limit shows; nobody waits for it.
					void runtime.value.host
						.root((root) => placer.confirm(root), BACKGROUND_CONTEXT)
						.catch((error: unknown) =>
							reportError("balancer: the machines were not asked what they are", error, BACKGROUND_CONTEXT),
						);
					return null;
				},
				setSeparateVerifier: ({ on }, ctx) => {
					byHand();
					return value.update((config) => ({ ...config, separateVerifier: on }), ctx);
				},
				setSpread: async ({ on }, ctx) => {
					await spread.update(() => on, ctx);
					// On, the next look chooses.
					if (!on) await asServer((root) => startOn(null, root), ctx);
					return null;
				},
				// Set here with a file too: rstack has no such rule.
				setBusy: async ({ machine, when }, ctx) => {
					let ids: readonly string[] = [machine];
					if (caller.kind === "agent") {
						const by = { principal: principal(), workspace: caller.session };
						ids = await asServer((root) => placer.idsOf(by, machine, root), ctx);
					}
					const none = when.cpuPercent === null && when.ramGb === null;
					// The machine's one rule from now on, whichever of its ids had one.
					return busy.update((rules) => {
						const others = Object.entries(rules).filter(([id]) => !ids.includes(id));
						return Object.fromEntries(none ? others : [...others, [ids[0]!, when]]);
					}, ctx);
				},
				setRepo: ({ repo, machines }, ctx) => {
					byHand();
					if (!REPO_PATTERN.test(repo)) throw invalid("args", "balancer: a repo is owner/name");
					return value.update((config) => {
						const others = config.repos.filter((each) => each.repo.toLowerCase() !== repo.toLowerCase());
						return { ...config, repos: machines === null ? others : [...others, { repo, machines }] };
					}, ctx);
				},
				forgetFile: (_args, ctx) =>
					asServer(async (root) => {
						await refresh(runtime.value.home, root);
						const { path, named } = dispatchPath(runtime.value.home);
						if ((await settingsNow(root)).file?.status !== "missing" || named)
							throw invalid("args", `balancer: ${path} ${named ? "is named by RSTACK_DISPATCH" : "is there"}`);
						return store.forgetFile({}, root);
					}, ctx),
				machines: async ({ workspace, ...wanted }, ctx) => {
					const by = principal();
					const at = workspace ?? (by.kind === "worker" ? by.session : undefined)!;
					return asServer((root) => placer.now({ principal: by, workspace: at }, wanted, root), ctx);
				},
				open: async ({ workspace, name, model, shared, ...asked }, ctx) => {
					const by = principal();
					return asServer(async (root) => {
						const placed = await placer.place(
							{ principal: by, workspace },
							asked,
							// Made by the agents themselves, as their own `make` does: the same rights, defaults and privacy.
							(location) =>
								runtime.value.host.root(
									async (own) => {
										const make = withTicks(await own.get(Workspace, { workspace }), "make");
										if (make === undefined)
											throw forbidden(
												"balancer: you may not make a session there: it needs Editor (agents)",
											);
										const input = {
											location,
											...(model === undefined ? {} : { model }),
											...(shared === undefined ? {} : { shared }),
										};
										const made = await make.makeWorkspace({ kind: SessionWorkspace.name, name, input }, own);
										return sessionOf(made.workspace);
									},
									root,
									{ principal: by },
								),
							root,
						);
						return placed.opened
							? { ...placed, opened: "yes" as const, discarded: [...placed.discarded] }
							: { ...placed, opened: "no" as const, discarded: [...placed.discarded] };
					}, ctx);
				},
			};
		},
	});
});

/** The machines left out, each with why, after a line. */
function othersOf(discarded: readonly Discarded[]): string {
	return discarded.length === 0 ? "" : ` (${discarded.map(({ machine, why }) => `${machine}: ${why}`).join("; ")})`;
}
