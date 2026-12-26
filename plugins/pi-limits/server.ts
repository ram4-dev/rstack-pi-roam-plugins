// Whose limits a person sees, how each is asked, and what the sessions they may read consumed.
import { createHash } from "node:crypto";
import {
	type Admission,
	type AdmitSelf,
	allow,
	type Context,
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
	ThingsList,
	type Watchable,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Machines } from "@earendil-works/pi-roam/v1/environments";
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
import type { Account } from "./account.ts";
import { askMachine, type Runs, whoOnMachine } from "./ask-machine.ts";
import { askChatgpt, askClaude, askRadius, tokenOf, whoOnChatgpt, whoOnClaude, whoOnRadius } from "./ask-provider.ts";
import { KINDS, Limits, Shown, typeOf } from "./contract.ts";
import { accountAt, entriesOf, isUnknown, type Knows, reached, type Source, sourcesOf, type Told } from "./entries.ts";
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
/** What a source answers: its limits, and whose they are as far as it says. */
type Answer = Told & { readonly account: Account | undefined };

/** A percentage moves slowly, and the addresses that are not documented refuse who asks often. */
const PROVIDER_MS = 10 * 60_000;
/** A CLI starts for this one. */
const MACHINE_MS = 20 * 60_000;
/** Whose a sign-in is hardly ever changes; one asked for its limits says it again each time. */
const WHO_MS = 3 * 60 * 60_000;
const WHO_AGAIN_MS = 20 * 60_000;
/** One that didn't answer goes after the others of its account for this long. */
const REST_MS = 60 * 60_000;
/** How many of an account's are tried in one go. */
const TRIES = 3;

export default defineFacet((host, facet) => {
	serveStore(host);
	facet.contribute(Preferences, [Shown]);
	const say = (line: string) => console.info(`${new Date().toISOString()} limits: ${line}`);
	/** Whose each source is, and the limits of each account. */
	const who = new Poller<Account>((line) => say(`account of ${line}`), { pauseMs: 500 });
	const limits = new Poller<Told>(say, { mostMs: TRIES * 60_000 });
	const knows: Knows = { who: (source) => who.known(source), limits: (key) => limits.known(key) };
	/** What each page looks at, whose sources may be of the same accounts. */
	const looked = new Map<object, readonly Source[]>();
	const resting = new Map<string, number>();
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
			() => {
				who.close();
				limits.close();
			},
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

	/** The token of one of Pi's own providers, as Pi's server, once Pi says how it signed in. */
	const authorized = ({ workspace, provider: { provider: thing, kind } }: Source, context: Context) => {
		const { host, provider } = now();
		return host.root(async (root: Root) => {
			const held = await provider({ workspace, thing }, root).catch(() => {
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
	};
	/** Whose the last token of each was: only a new one is asked about. */
	const tokens = new Map<string, { readonly digest: string; readonly account: Account | undefined }>();
	const whoseIs = async ({ id, provider: { kind } }: Source, token: string, context: Context) => {
		if (kind !== KINDS.anthropic) return whoOnChatgpt(token);
		const digest = createHash("sha256").update(token).digest("hex");
		const before = tokens.get(id);
		if (before?.digest === digest) return before.account;
		const account = await whoOnClaude(token, context);
		tokens.set(id, { digest, account });
		return account;
	};
	const machineOf = async ({ workspace, machine }: Source, context: Context): Promise<Runs> => {
		const { host, keep } = now();
		const there = await host
			.root(
				async (root: Root) => reachMachine(await root.get(Things, {}), keep, workspace, machine!.machine, root),
				context,
			)
			.catch(() => undefined);
		if (there === undefined || there.platform !== "posix") throw new NoLimits("offline");
		return there.env as unknown as Runs;
	};
	const askWho = async (source: Source, context: Context): Promise<Account> => {
		const { kind } = source.provider;
		if (source.machine !== null) return whoOnMachine(kind, await machineOf(source, context), context);
		const account =
			kind === KINDS.radius
				? whoOnRadius(now().radius)
				: await whoseIs(source, await authorized(source, context), context);
		if (account === undefined) throw new NoLimits("noAccount");
		return account;
	};
	const askLimits = async (source: Source, context: Context): Promise<Answer> => {
		const { kind } = source.provider;
		const documented = DOCUMENTED.has(kind);
		if (source.machine !== null)
			return { ...(await askMachine(kind, await machineOf(source, context), context)), documented };
		if (kind === KINDS.radius) {
			const { radius } = now();
			return { account: whoOnRadius(radius), windows: await askRadius(radius, context), documented };
		}
		const token = await authorized(source, context);
		// Whose it is can fail to be told where its limits are.
		const account = await whoseIs(source, token, context).catch(() => undefined);
		const windows = await (kind === KINDS.anthropic ? askClaude(token, context) : askChatgpt(token, context));
		return { account, windows, documented };
	};

	/** Those of an account that can be asked now, whoever looks at them: first the ones that answered, Pi's own before. */
	const askable = (key: string): Source[] => {
		const all = new Map([...looked.values()].flat().map((source) => [source.id, source]));
		const after = ({ id, machine }: Source) =>
			((resting.get(id) ?? 0) > Date.now() ? 2 : 0) + (machine === null ? 0 : 1);
		return [...all.values()]
			.filter((source) => reached(source) && accountAt(source, knows)?.key === key)
			.sort((a, b) => after(a) - after(b));
	};
	/** An account's limits from one of its sources: another is asked only when that one doesn't answer. */
	const askAccount = async (key: string, context: Context): Promise<Told> => {
		let first: unknown;
		for (const source of askable(key).slice(0, TRIES)) {
			try {
				const { account, ...told } = await askLimits(source, context);
				if (account?.key === key) {
					resting.delete(source.id);
					return told;
				}
				// Another has signed in there since: it is not this account's any more.
				who.tell(source.id, account ?? "noAccount");
				first ??= new NoLimits("network");
			} catch (error) {
				first ??= error;
				const { why, waitMs } = error instanceof NoLimits ? error : new NoLimits("network");
				if (why === "signIn") who.tell(source.id, why);
				resting.set(source.id, Date.now() + Math.max(REST_MS, waitMs));
				// It asked the account to wait, by whichever way.
				if (why === "tooMany") throw error;
			}
		}
		throw first ?? new NoLimits("offline");
	};
	const askAlone = async (source: Source, context: Context): Promise<Told> => {
		const { account, ...told } = await askLimits(source, context);
		if (account !== undefined) who.tell(source.id, account);
		return told;
	};

	const whoAsks = (sources: readonly Source[]): Ask<Account>[] =>
		sources
			.filter((source) => source.family !== null && reached(source))
			// Pi's own first: it answers at once, and names the account.
			.sort((a, b) => Number(a.machine !== null) - Number(b.machine !== null))
			.map((source) => ({
				...{ key: source.id, everyMs: WHO_MS, againMs: WHO_AGAIN_MS },
				read: (context) => askWho(source, context),
			}));
	const everyMs = (source: Source | undefined) => (source?.machine === null ? PROVIDER_MS : MACHINE_MS);
	const limitsAsks = (sources: readonly Source[]): Ask<Told>[] => {
		const keys = new Set(sources.filter(reached).flatMap((source) => accountAt(source, knows)?.key ?? []));
		return [
			...[...keys].map((key) => ({
				...{ key, everyMs: everyMs(askable(key)[0]), soonerMs: untilRenewed },
				read: (context: Context) => askAccount(key, context),
			})),
			...sources
				.filter((source) => isUnknown(source, knows))
				.map((source) => ({
					...{ key: source.id, everyMs: everyMs(source), soonerMs: untilRenewed },
					read: (context: Context) => askAlone(source, context),
				})),
		];
	};

	host.serve(
		Limits,
		({ workspace }, principal, _admitted, self) => {
			const list = self.get(ThingsList, { workspace, kind: ModelProvider.name, from: "" });
			const machines = self.get(Machines, { workspace });
			const changed = self.writable(0);
			const providers = self.derive([list.list], ([things]) =>
				things.rows.flatMap(({ thing, kind, name, hidden }) =>
					hidden ? [] : [{ provider: thing as ProviderId, kind, type: typeOf(kind), name }],
				),
			);
			const sources = self.derive([providers, machines.machines], ([all, there]) =>
				sourcesOf(
					workspace,
					all,
					there.rows.flatMap(({ machine, name, access, status }) =>
						access === "use" ? [{ machine, name, ready: status === "ready" }] : [],
					),
				),
			);
			const entries = self.derive([sources, changed], ([all]) => entriesOf(all, knows));
			// Followed only while a page shows the bar: that is when limits are asked for.
			self.onLive(async (ctx) => {
				const holder = {};
				const look = (all: readonly Source[]) => {
					const before = new Set(
						looked
							.get(holder)
							?.filter(reached)
							.map(({ id }) => id),
					);
					const back = looked.has(holder) ? all.filter((each) => reached(each) && !before.has(each.id)) : [];
					looked.set(holder, all);
					who.want(holder, whoAsks(all));
					limits.want(holder, limitsAsks(all));
					// A machine that is on again: what failed while it was off needn't wait its turn.
					for (const source of back) resting.delete(source.id);
					who.refresh(back.filter(({ id }) => knows.who(id)?.why === "offline").map(({ id }) => id));
					const keys = back.flatMap((source) => accountAt(source, knows)?.key ?? []);
					limits.refresh(keys.filter((key) => knows.limits(key)?.state === "failed"));
				};
				const stops = [
					who.listen(() => {
						changed.set(changed.value + 1);
						limits.want(holder, limitsAsks(looked.get(holder) ?? []));
					}),
					limits.listen(() => changed.set(changed.value + 1)),
				];
				ctx.abortSignal?.addEventListener(
					"abort",
					() => {
						for (const stop of stops) stop();
						looked.delete(holder);
						who.want(holder, []);
						limits.want(holder, []);
					},
					{ once: true },
				);
				const watch = await sources.watch(ctx);
				if (ctx.abortSignal?.aborted) return;
				look(watch.value);
				watch.start(async (call) => {
					if (call.kind === "value") look(call.value);
				});
			});
			return {
				providers,
				accounts: self.derive([entries], ([{ accounts }]) => accounts),
				apart: self.derive([entries], ([{ apart }]) => apart),
				refresh: async () => {
					for (const { id } of sources.value) resting.delete(id);
					who.refresh(sources.value.map(({ id }) => id));
					limits.refresh(entries.value.accounts.map(({ id }) => id));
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

/** What their providers document for this use. */
const DOCUMENTED: ReadonlySet<string> = new Set([KINDS.radius, KINDS.codex, KINDS.claudeCode]);

const MINUTE_MS = 60_000;
/** A window about to be renewed: what it says then is what matters. */
const untilRenewed = ({ windows }: Told): number =>
	Math.min(
		...windows.map(({ resetsAt }) => resetsAt + MINUTE_MS - Date.now()).filter((ms) => ms > MINUTE_MS),
		Number.POSITIVE_INFINITY,
	);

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
