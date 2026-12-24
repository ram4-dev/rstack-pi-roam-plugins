// Whose limits a person sees, how each is asked, and what the sessions they may read consumed.
import {
	type Admission,
	type AdmitSelf,
	allow,
	type Ctx,
	callerKeyOf,
	constant,
	contribute,
	defineFacet,
	deny,
	type Host,
	invalid,
	type PiRoamPrincipal,
	type SessionId,
	type ThingId,
	ThingsList,
	type Watchable,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, Machines } from "@earendil-works/pi-roam/v1/environments";
import { ModelProvider, type ProviderId } from "@earendil-works/pi-roam/v1/providers";
import {
	callerOfPrincipal,
	givesTo,
	ServerRuntime,
	SessionAccess,
	Things,
	thingAs,
} from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, type MachineKeep, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { RadiusAccess, type RadiusAccessValue } from "@earendil-works/pi-roam/v1/server/radius";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { askMachine, machineTells, type Runs } from "./ask-machine.ts";
import { askChatgpt, askClaude, askRadius, tokenOf } from "./ask-provider.ts";
import { KINDS, Limits, type LimitWindow, type ProviderLimits, Shown, typeOf } from "./contract.ts";
import { Ledger } from "./own.ts";
import { limitsPlugin } from "./plugin.ts";
import { type Ask, Poller } from "./poller.ts";
import { NoLimits } from "./read.ts";
import { reportOf } from "./report.ts";
import { Store, serveStore } from "./store.ts";

type Root = Ctx<PiRoamPrincipal>;
type Server = {
	readonly host: Pick<Host<PiRoamPrincipal>, "root">;
	readonly keep: MachineKeep;
	readonly radius: RadiusAccessValue | undefined;
	readonly provider: ReturnType<typeof thingAs<typeof ModelProvider>>;
};
type Provider = { readonly thing: ThingId; readonly kind: string; readonly name: string };
/** A machine as far as a line says it; `ready`: it can be asked now. */
type Machine = { readonly machine: MachineId; readonly name: string; readonly ready: boolean };

/** A percentage moves slowly, and the addresses that are not documented refuse who asks often. */
const PROVIDER_MS = 10 * 60_000;
/** A CLI starts for this one. */
const MACHINE_MS = 20 * 60_000;

export default defineFacet((host, facet) => {
	serveStore(host);
	facet.contribute(Preferences, [Shown]);
	const poller = new Poller((line) => console.info(`${new Date().toISOString()} limits: ${line}`));
	let server: (() => Server) | undefined;
	const now = () => {
		if (server === undefined) throw invalid("args", "limits: still starting");
		return server();
	};
	contribute(host, limitsPlugin.id("server"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const connections = self.registry(MachineConnections);
		const radius = self.registry(RadiusAccess);
		const provider = thingAs(self, ModelProvider);
		server = () => ({ host: runtime.value.host, keep: connections.value, radius: radius.value, provider });
		self.open(
			async () => undefined,
			() => poller.close(),
		);
		self.onLive((ctx) =>
			runtime.value.host.root(async (root) => {
				await (await root.get(Store, {})).begin({ now: Date.now() }, root);
			}, ctx),
		);
		self.contribute(SessionRemoved, async (session, ctx) => {
			await (await ctx.get(Store, {})).forget({ session }, ctx);
		});
	});

	/** Asks a provider for its limits as Pi's server, once Pi says how it signed in. */
	const askProvider =
		(workspace: WorkspaceId, { thing, kind }: Provider): Ask["read"] =>
		async (context) => {
			const { host, provider, radius } = now();
			if (kind === KINDS.radius) return askRadius(radius, context);
			const token = await host.root(async (root: Root) => {
				const held = await provider({ workspace, thing: thing as ProviderId }, root).catch(() => {
					throw new NoLimits("network");
				});
				try {
					const { method, status } = held.info.value;
					if (method !== "oauth") throw new NoLimits("apiKey");
					if (kind === KINDS.openai) throw new NoLimits("chatgpt");
					if (status !== "signedIn") throw new NoLimits("signIn");
					const use = withTicks(held, "use");
					if (use === undefined) throw new NoLimits("signIn");
					return await tokenOf(() => use.authorize({}, root));
				} finally {
					held.release();
				}
			}, context);
			return kind === KINDS.anthropic ? askClaude(token, context) : askChatgpt(token, context);
		};
	const askThere =
		(workspace: WorkspaceId, kind: string, { machine }: Machine): Ask["read"] =>
		async (context) => {
			const { host, keep } = now();
			const reached = await host
				.root(
					async (root: Root) => reachMachine(await root.get(Things, {}), keep, workspace, machine, root),
					context,
				)
				.catch(() => undefined);
			if (reached === undefined || reached.platform !== "posix") throw new NoLimits("offline");
			return askMachine(kind, reached.env as unknown as Runs, context);
		};

	host.serve(
		Limits,
		({ workspace }, principal, _admitted, self) => {
			const list = self.get(ThingsList, { workspace, kind: ModelProvider.name, from: "" });
			const machines = self.get(Machines, { workspace });
			const changed = self.writable(0);
			const lines = self.derive([list.list, machines.machines], ([things, there]) =>
				linesOf(
					things.rows.flatMap(({ thing, kind, name, hidden }) => (hidden ? [] : [{ thing, kind, name }])),
					there.rows.flatMap(({ machine, name, access, status }) =>
						access === "use" ? [{ machine, name, ready: status === "ready" }] : [],
					),
				),
			);
			const asksOf = (all: readonly Line[]): Ask[] =>
				all.flatMap(({ row: { id }, provider, machine }) => {
					if (machine !== null && !machine.ready) return [];
					if (machine !== null)
						return [{ key: id, everyMs: MACHINE_MS, read: askThere(workspace, provider.kind, machine) }];
					return ASKED.has(provider.kind)
						? [{ key: id, everyMs: PROVIDER_MS, read: askProvider(workspace, provider) }]
						: [];
				});
			// Followed only while a page shows the bar: that is when limits are asked for.
			self.onLive(async (ctx) => {
				const holder = {};
				const stop = poller.listen(() => changed.set(changed.value + 1));
				ctx.abortSignal?.addEventListener(
					"abort",
					() => {
						stop();
						poller.want(holder, []);
					},
					{ once: true },
				);
				const watch = await lines.watch(ctx);
				poller.want(holder, asksOf(watch.value));
				watch.start(async (call) => {
					if (call.kind === "value") poller.want(holder, asksOf(call.value));
				});
			});
			return {
				providers: self.derive([lines, changed], ([all]) =>
					all.map(({ row }) => ({ ...row, ...known(poller, row) })),
				),
				refresh: async () => {
					poller.refresh(lines.value.map(({ row }) => row.id));
					return null;
				},
				report: async ({ starts }, ctx) => {
					const { host } = now();
					const { hours, since } = await host.root(async (root: Root) => {
						const store = await root.get(Store, {});
						return {
							hours: await store.hours({ from: starts[0]! }, root),
							since: await store.begin({ now: Date.now() }, root),
						};
					}, ctx);
					const sessions = [...new Set(hours.map(({ session }) => session))];
					const readable = await host.root((root: Root) => readableBy(principal, sessions, root), ctx);
					return reportOf(
						hours.filter(({ session }) => readable.has(session)),
						starts,
						since,
					);
				},
			};
		},
		{ admit: admitPerson },
	);
	host.serve(
		Ledger,
		(_params, _principal, { session }, self) => {
			const store = self.get(Store, {});
			return {
				tell: ({ spent }, ctx) => store.tell({ session, madeAt: madeAt(session), now: Date.now(), spent }, ctx),
			};
		},
		{
			admit: (_params, principal) =>
				constant(
					principal.kind === "worker" ? allow({ session: principal.session }) : deny("limits: sessions only"),
				),
		},
	);
});

/** Those asked by the server; a harness is asked on its machines. */
const ASKED: ReadonlySet<string> = new Set([KINDS.anthropic, KINDS.openai, KINDS.openaiCodex, KINDS.radius]);
/** What their providers document for this use. */
const DOCUMENTED: ReadonlySet<string> = new Set([KINDS.radius, KINDS.codex, KINDS.claudeCode]);

type Line = { row: ProviderLimits; provider: Provider; machine: Machine | null };

/** A line for each provider, and for each machine of one whose limits its machines tell. */
function linesOf(providers: readonly Provider[], machines: readonly Machine[]): Line[] {
	return providers.flatMap((provider): Line[] => {
		const { thing, kind, name } = provider;
		const line = (id: string, machine: Machine | null): Line => ({
			row: {
				...{ id, provider: thing as ProviderId, kind: kind as ProviderLimits["kind"], type: typeOf(kind), name },
				...{ machine: machine?.name ?? "", documented: DOCUMENTED.has(kind) },
				...{ state: "silent", why: machine?.ready ? "none" : (WHY_NOT[kind] ?? "unknown"), at: 0, windows: [] },
			},
			provider,
			machine,
		});
		if (machineTells(kind) && machines.length > 0)
			return machines.map((machine) => line(`${thing}@${machine.machine}`, machine));
		return [line(thing, null)];
	});
}
const WHY_NOT: Readonly<Record<string, ProviderLimits["why"]>> = {
	[KINDS.compatible]: "ownAddress",
	[KINDS.claudeCode]: "offline",
	[KINDS.codex]: "offline",
	[KINDS.antigravity]: "noReport",
	[KINDS.openCode]: "noReport",
};

/** What is known of a line's limits, over what it says before it was asked. */
function known(poller: Poller, { id, kind, why }: ProviderLimits): Partial<ProviderLimits> {
	const answer = poller.known(id);
	if (answer !== undefined) return { ...answer, windows: answer.windows as LimitWindow[] };
	return ASKED.has(kind) || (id.includes("@") && why !== "offline") ? { state: "waiting", why: "none" } : {};
}

/** How many sessions are checked at once. */
const BATCH = 16;

/** Those of `sessions` whose conversations `principal` may read now, as Pi's own search asks it. */
async function readableBy(
	principal: PiRoamPrincipal,
	sessions: readonly SessionId[],
	root: Root,
): Promise<Set<SessionId>> {
	const callerKey = callerKeyOf(callerOfPrincipal(principal));
	const readable = new Set<SessionId>();
	for (let at = 0; at < sessions.length; at += BATCH)
		await Promise.all(
			sessions.slice(at, at + BATCH).map(async (session) => {
				const access = await root.get(SessionAccess, { session, callerKey });
				if (access.answer.value?.ticks.includes("read") === true) readable.add(session);
				access.release();
			}),
		);
	return readable;
}

/** When a session was made: its id is a UUIDv7, which begins with it. */
export function madeAt(session: SessionId): number {
	const ms = Number.parseInt(session.replaceAll("-", "").slice(0, 12), 16);
	return Number.isFinite(ms) ? ms : 0;
}

const HERE: Admission<Record<string, never>> = allow({});
const NOT_HERE: Admission<never> = deny("limits: people present here only");

function admitPerson(
	{ workspace }: { readonly workspace: WorkspaceId },
	principal: PiRoamPrincipal,
	self: AdmitSelf,
): Watchable<Admission<Record<string, never>>> {
	if (principal.kind !== "person") return constant(NOT_HERE);
	const answers = givesTo(self, workspace, callerOfPrincipal(principal));
	return self.derive([answers], ([answers]) => (Object.hasOwn(answers, workspace) ? HERE : NOT_HERE));
}
