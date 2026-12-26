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
	until,
	uuidv7,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, serveRequestTypes, serveSelections, thingServer } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { AutomationPlacers } from "./automations.ts";
import { CrewPlacers } from "./captains.ts";
import { type Waiter, Waiters } from "./contract.server.ts";
import {
	BalancerKind,
	BusyRules,
	Config,
	type ConfigV1,
	type Discarded,
	type FileView,
	type MachinesNow,
	type Measured,
	NO_CONFIG,
	type Opened,
	type OpenedNow,
	REPO_PATTERN,
	Strained,
	type Waiting,
} from "./contract.ts";
import { AutomationQueues, CrewQueues } from "./crew-queue.ts";
import { dispatchPath } from "./dispatch.ts";
import { fileOf, follow, refresh } from "./file.ts";
import type { Server } from "./gauge.ts";
import { configToV1, fromV1, newMachine, ruleToV1 } from "./limits.ts";
import { makeAs, type Own, ownWaiter } from "./own.ts";
import { type PlaceAsked, Placer, settingsNow, withChanges } from "./placer.ts";
import { balancerPlugin } from "./plugin.ts";
import { LOOK_MS, Queue } from "./queue.ts";
import { SPREAD_MS, startOn } from "./spread.ts";
import { BalancerStore, inOrder, isUrgent, type Kept, serveStore } from "./store.ts";
import { BusySessions } from "./taken.ts";
import { WATCH_MS, watchMachines } from "./watch.ts";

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

const sameArgs = <T>(args: T): T => args;
/** Holders built before the queue: they are told no at once, as they know. */
const BEFORE_QUEUE = {
	args: <T>(args: T) => ({ ...args, queue: false }),
	result: (opened: OpenedNow): Opened =>
		opened.opened === "queued" ? { opened: "no", why: opened.why, discarded: opened.discarded } : opened,
};
const measuredBefore = (measured: Measured | null) => {
	if (measured === null) return null;
	const { swapTotalGb: _swap, promisedGb: _promised, ...before } = measured;
	return before;
};
const machinesBefore = ({ file, machines }: MachinesNow) => ({
	file,
	machines: machines.map(({ measured, ...row }) => ({ ...row, measured: measuredBefore(measured) })),
});
/** The file as they know it: with no machine's own limits. */
const fileBefore = (file: FileView | null) => {
	if (file === null || file.dispatch === null) return file === null ? null : { ...file, dispatch: null };
	const { queue: _queue, machines, ...dispatch } = file.dispatch;
	return {
		...file,
		dispatch: {
			...dispatch,
			machines: machines.map(({ name, roles, maxSessions }) => ({ name, roles, maxSessions })),
		},
	};
};

/** Holders of 0.1's. */
const BEFORE_AUTO = {
	state: { config: configToV1 },
	methods: {
		open: BEFORE_QUEUE,
		setMachine: { args: sameArgs },
		previewImport: "refuse" as const,
		applyImport: "refuse" as const,
		machines: {
			args: sameArgs,
			result: ({ machines }: MachinesNow) =>
				machines.map(({ limit: _limit, busy: _busy, rule, measured, ...row }) => {
					if (measured === null) return { ...row, rule: ruleToV1(rule), measured };
					const { loadPerCore: _load, cpuWaitPercent: _waited, ...before } = measuredBefore(measured)!;
					return { ...row, rule: ruleToV1(rule), measured: before };
				}),
		},
	},
};

/** Holders of versions 3 to 5: their machines come without `busy`. */
const withoutBusy = (now: MachinesNow) => {
	const { file, machines } = machinesBefore(now);
	return { file, machines: machines.map(({ busy: _busy, ...row }) => row) };
};
const BEFORE_AGENTS_BUSY = {
	state: { file: fileBefore },
	methods: { open: BEFORE_QUEUE, machines: { args: sameArgs, result: withoutBusy } },
};

export default defineFacet((host) => {
	serveStore(host);
	serveSelections(host, [BusySessions]);
	// One for the whole server: its line is what keeps two choices apart.
	let server: (() => Server) | undefined;
	let waiters: () => readonly Waiter[] = () => [];
	const placer = new Placer(
		() => {
			if (server === undefined) throw invalid("args", "balancer: still starting");
			return server();
		},
		(row) => waiters().some(({ origin }) => origin === row.origin),
	);
	const queue = new Queue(placer, () => waiters());
	host.serve(Waiters, { compose: (table) => table.map(({ value }) => value) });
	contribute(host, balancerPlugin.id("server"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const connections = self.registry(MachineConnections);
		serveRequestTypes(self, [Strained]);
		const waiting = self.registry(Waiters);
		waiters = () => waiting.value ?? [];
		self.contribute(Waiters, ownWaiter(placer));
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
		/** Runs `look` every `ms`, one at a time: a slow machine holds up one look, not the next ones too. */
		const every = (ms: number, what: string, look: (root: Root) => Promise<void>) => {
			let looking = false;
			const once = async () => {
				if (looking) return;
				looking = true;
				await runtime.value.host
					.root(async (root) => {
						if (await isSetUp(root)) await look(root);
					}, BACKGROUND_CONTEXT)
					.catch((error: unknown) => reportError(`balancer: ${what}`, error, BACKGROUND_CONTEXT))
					.finally(() => {
						looking = false;
					});
			};
			self.open(
				async () => {
					const timer = setInterval(() => void once(), ms);
					return () => clearInterval(timer);
				},
				(stop) => stop(),
			);
		};
		every(LOOK_MS, "the queue was not looked at", (root) => queue.pass(root));
		every(WATCH_MS, "the machines were not looked at", (root) => watchMachines(placer, root));
		const leave = async (ticket: string, root: Root) => {
			await (await root.get(BalancerStore, {})).unqueue({ id: ticket, held: false }, root);
		};
		self.contribute(CrewQueues, {
			place: async ({ home, owner, captain, ticket, ...asked }, make, root) => {
				if (!(await isSetUp(root))) return null;
				await placer.lead(captain, root);
				const asker = { principal: { kind: "person", person: owner, name: "" }, workspace: home } as const;
				const placed = await placer.place(asker, asked, make, root, { ...ticket, origin: "ram4.captains" });
				if (placed.opened) return placed;
				if (placed.place !== undefined) return { queued: { place: placed.place, why: placed.why } };
				throw forbidden(`balancer: ${placed.why}, so nothing was opened${othersOf(placed.discarded)}`);
			},
			cancel: async (ticket, root) => (await root.get(BalancerStore, {})).cancel({ id: ticket }, root),
			leave,
			waiting: async (tickets, root) => {
				const all = await (await root.get(BalancerStore, {})).waiting({}, root);
				return all.filter(({ id }) => tickets.includes(id)).map(({ id }) => id);
			},
		});
		self.contribute(AutomationQueues, {
			place: async ({ home, owner, usual, ticket }, make, root) => {
				if (!(await isSetUp(root))) return null;
				const asker = { principal: { kind: "person", person: owner, name: "" }, workspace: home } as const;
				const placed = await placer.place(asker, { usual }, make, root, { ...ticket, origin: "ram4.automations" });
				if (placed.opened) return { session: placed.session };
				if (placed.place !== undefined) return { queued: { place: placed.place, why: placed.why } };
				throw forbidden(`balancer: ${placed.why}, so nothing was opened${othersOf(placed.discarded)}`);
			},
			leave,
		});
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
		self.contribute(AutomationPlacers, {
			place: async ({ home, owner, usual }, make, root) => {
				if (!(await isSetUp(root))) return null;
				const asker = { principal: { kind: "person", person: owner, name: "" }, workspace: home } as const;
				const placed = await placer.place(asker, { usual }, make, root);
				return placed.opened ? { session: placed.session } : `${placed.why}${othersOf(placed.discarded)}`;
			},
		});
	});
	thingServer(host, BalancerKind, {
		values: [Configs, Spreads, Busies],
		accepts: {
			1: BEFORE_AUTO,
			2: BEFORE_AUTO,
			3: BEFORE_AGENTS_BUSY,
			4: BEFORE_AGENTS_BUSY,
			5: { ...BEFORE_AGENTS_BUSY, methods: { ...BEFORE_AGENTS_BUSY.methods, setBusy: { args: sameArgs } } },
			6: {
				state: { file: fileBefore },
				methods: { open: BEFORE_QUEUE, machines: { args: sameArgs, result: machinesBefore } },
			},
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
			const rows = self.liveQuery(store.queue.all, {}, { first: 1_000 });
			const waitingNow = self.derive([rows], ([{ rows }]) => inOrder(rows).map(waitingOf));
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
				queue: () => waitingNow,
				moveWaiting: ({ id, to }, ctx) => store.move({ id, to }, ctx),
				cancelWaiting: ({ id }, ctx) =>
					asServer(async (root) => {
						const row = (await store.waiting({}, root)).find((each) => each.id === id);
						const mine = caller.kind !== "agent" || (row !== undefined && askedBy(row) === caller.session);
						if (row === undefined || !mine)
							throw invalid("args", "balancer: that one waits no more: it opened already, or was taken out");
						// Out first: given its machine in this moment, it is opened, and that is what is said.
						if (!(await store.cancel({ id }, root)))
							throw invalid("args", "balancer: too late: it has its machine and is being opened");
						if (caller.kind !== "agent") await queue.tellEnd(row, "cancelled", "a person cancelled it", root);
						return null;
					}, ctx),
				myWaiting: async (_args, ctx) => {
					const by = principal();
					const all = (await store.waiting({}, ctx)).map((row, index) => [row, waitingOf(row, index)] as const);
					return all.flatMap(([row, waiting]) =>
						by.kind === "worker" && askedBy(row) === by.session ? [waiting] : [],
					);
				},
				setMachine: async ({ machine, rule }, ctx) => {
					const { receives, roles, maxSessions, minRamGb, minDiskGb } = rule;
					if (receives === "on" || [roles, maxSessions, minRamGb, minDiskGb].some((each) => each !== undefined))
						byHand();
					const ram = hardware.value.rows.find((each) => each.machine === machine)?.ramTotalGb;
					await value.update((config) => {
						config.machines[machine] = { ...(config.machines[machine] ?? newMachine(ram)), ...rule };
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
				open: async ({ workspace, name, model, shared, priority, queue: waits, ...asked }, ctx) => {
					const by = principal();
					const session = by.kind === "worker" ? by.session : undefined;
					const id = uuidv7();
					const own = { workspace, name, model, shared, by: session! };
					return asServer(async (root) => {
						const info = await until((await root.get(Workspace, { workspace: session! })).info, () => true, root);
						const placed = await placer.place(
							{ principal: by, workspace },
							asked,
							(location) => makeAs(placer, by, own, location, root),
							root,
							waits === false
								? undefined
								: {
										id,
										origin: balancerPlugin.name,
										name,
										by: info.name,
										urgent: priority === "high",
										extra: JSON.stringify(own),
									},
						);
						const discarded = [...placed.discarded];
						if (placed.opened) return { ...placed, opened: "yes" as const, discarded };
						const { why, place } = placed;
						if (place === undefined) return { opened: "no" as const, why, discarded };
						return { opened: "queued" as const, id, place, why, discarded };
					}, ctx);
				},
			};
		},
	});
});

/** One that waits, as people and agents read it. */
function waitingOf(row: Kept, index: number): Waiting {
	const { repo = null, ramGb = null } = JSON.parse(row.asked) as PlaceAsked;
	const { id, name, by, why, at } = row;
	return { id, place: index + 1, why, name, by, repo, ramGb, urgent: isUrgent(row), at, opening: row.machine !== "" };
}

/** The session whose agents asked for it with this plugin's own tool; `undefined`: another's. */
const askedBy = ({ origin, extra }: Kept) =>
	origin === balancerPlugin.name ? (JSON.parse(extra) as Own).by : undefined;

/** The machines left out, each with why, after a line. */
function othersOf(discarded: readonly Discarded[]): string {
	return discarded.length === 0 ? "" : ` (${discarded.map(({ machine, why }) => `${machine}: ${why}`).join("; ")})`;
}
