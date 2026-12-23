// The harnesses on the server: a model provider each, whose models are every machine's, and what each machine has.
import {
	type Admission,
	type AdmitSelf,
	allow,
	BACKGROUND_CONTEXT,
	constant,
	contribute,
	type Ctx,
	defineFacet,
	deny,
	type EpochMs,
	type FacetHost,
	type Host,
	invalid,
	type PiRoamPrincipal,
	type Static,
	type Watchable,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { type MachineRow, Machines } from "@earendil-works/pi-roam/v1/environments";
import { DEFAULT_PROMPT_CACHE, type ModelInfo, type ModelsRefreshedAt, PromptCache } from "@earendil-works/pi-roam/v1/providers";
import { callerOfPrincipal, givesTo, ServerRuntime, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, type MachineKeep } from "@earendil-works/pi-roam/v1/server/environments";
import { ModelDefinitions, ModelRows, modelRows, setPromptCache } from "@earendil-works/pi-roam/v1/server/providers";
import {
	AntigravityProvider,
	ClaudeCodeProvider,
	CodexProvider,
	definitionOf,
	HarnessesHere,
	HarnessIdSchema,
	OpenCodeProvider,
	typeOf,
} from "./contract.ts";
import { ANTIGRAVITY, CLAUDE, CODEX, type HarnessFacts, HARNESSES, OPENCODE } from "./harnesses.ts";
import { antigravityPlugin } from "./plugin.ts";
import { type Asked, Prober, reachThrough, report } from "./prober.ts";

type Root = Ctx<PiRoamPrincipal>;
type Server = { readonly host: Pick<Host<PiRoamPrincipal>, "root">; readonly keep: MachineKeep };
type Row = Static<typeof MachineRow>;

/** A harness's models on every machine asked: one list for the Pi. */
const Catalog = antigravityPlugin.local("harness-catalog", {
	version: 1,
	params: { harness: HarnessIdSchema },
	members: { rows: ModelRows },
});

/** The machines a caller lets a harness be asked about: theirs to use, or their agents' to work on. */
const usable = (rows: readonly Row[]) => rows.filter(({ access, agentsWork }) => access === "use" || agentsWork);

export default defineFacet((host, self) => {
	let server: (() => Server) | undefined;
	const now = () => {
		if (server === undefined) throw invalid("args", "harnesses: still starting");
		return server();
	};
	const prober = new Prober(reachThrough(now), (line) => console.info(`${new Date().toISOString()} harnesses: ${line}`));
	contribute(host, antigravityPlugin.id("server"), (object) => {
		const runtime = object.registry(ServerRuntime);
		const connections = object.registry(MachineConnections);
		server = () => ({ host: runtime.value.host, keep: connections.value });
	});

	/** The machines that live in Pi itself, as its owner may use them. */
	const machinesOfPi = async (): Promise<readonly Asked[]> => {
		const { host } = now();
		const { workspace, owner } = await host.root(async (root: Root) => {
			const things = await root.get(Things, {});
			const [workspace, owner] = await Promise.all([things.pi({}, root), things.owner({}, root)]);
			return { workspace, owner };
		}, BACKGROUND_CONTEXT);
		return host.root(
			async (ctx: Root) => {
				const watch = await (await ctx.get(Machines, { workspace })).machines.watch(ctx);
				await watch.stop();
				return usable(watch.value.rows).map(({ machine }) => ({ machine, workspace }));
			},
			BACKGROUND_CONTEXT,
			{ principal: { kind: "person", person: owner, name: "" } },
		);
	};

	host.serve(Catalog, ({ harness }, object) => {
		const facts = HARNESSES.find(({ id }) => id === harness)!;
		const models = object.writable<ModelInfo[]>(prober.models(facts));
		object.onLive(async (ctx) => {
			const stop = prober.listen(() => models.set(prober.models(facts)));
			ctx.abortSignal?.addEventListener("abort", stop, { once: true });
			models.set(prober.models(facts));
			machinesOfPi()
				.then((machines) => prober.probe(machines, [facts]))
				.catch(report("the machines were not asked"));
		});
		return { rows: modelRows(object, object.derive([models], ([now]): ModelInfo[] => now)) };
	});

	serveHere(host, prober);

	const serveHarness = (kind: typeof AntigravityProvider, facts: HarnessFacts) => {
		// Antigravity's keeps the name it had when it was the only one: what is stored is under it.
		const name = facts === ANTIGRAVITY ? "prompt-cache" : `${facts.id}-prompt-cache`;
		const PromptCacheValue = antigravityPlugin.thingValue(kind, name, {
			version: 1,
			schema: PromptCache,
			empty: DEFAULT_PROMPT_CACHE,
		});
		thingServer(host, kind, {
			values: [PromptCacheValue],
			implement: ({ thing, self: object }) => {
				const rows = object.get(Catalog, { harness: facts.id });
				const refreshedAt = object.writable(prober.answeredAt(facts.id));
				object.onLive(async (ctx) => {
					const stop = prober.listen(() => refreshedAt.set(prober.answeredAt(facts.id)));
					ctx.abortSignal?.addEventListener("abort", stop, { once: true });
					refreshedAt.set(prober.answeredAt(facts.id));
				});
				const promptCache = PromptCacheValue.at(object, thing);
				return {
					info: constant({
						providerType: typeOf(facts),
						providerName: facts.name,
						method: "oauth" as const,
						status: "signedIn" as const,
						catalog: { kind: "listed" as const },
					}),
					models: object.list("models", rows.rows).value,
					// The CLI holds its own sign-in: nothing secret passes through Pi.
					authorize: async () => ({ auth: { apiKey: `${facts.id}-cli` } }),
					signInAgain: async () => {
						throw invalid("args", `harnesses: sign in with \`${facts.signIn}\` in a terminal of the machine`);
					},
					modelsRefreshedAt: object.derive(
						[refreshedAt],
						([at]): ModelsRefreshedAt => (at === 0 ? { kind: "never" } : { kind: "refreshed", at: at as EpochMs }),
					),
					refreshModels: async () => {
						await prober.probe(await machinesOfPi(), [facts], true);
						return null;
					},
					promptCache: promptCache.value,
					setPromptCache: (change, ctx) => setPromptCache(promptCache, change, ctx),
				};
			},
		});
		return {
			kind: kind.name,
			definition: async (_thing: unknown, model: string) => {
				const find = () => prober.models(facts).find((each) => each.model === model);
				// A server just started has asked no machine yet.
				if (find() === undefined && prober.answeredAt(facts.id) === 0) await prober.probe(await machinesOfPi(), [facts]);
				const info = find();
				return info === undefined ? undefined : definitionOf(facts, info);
			},
		};
	};
	// Four kinds of one shape: only their names differ.
	self.contribute(ModelDefinitions, [
		serveHarness(ClaudeCodeProvider as unknown as typeof AntigravityProvider, CLAUDE),
		serveHarness(CodexProvider as unknown as typeof AntigravityProvider, CODEX),
		serveHarness(OpenCodeProvider as unknown as typeof AntigravityProvider, OPENCODE),
		serveHarness(AntigravityProvider, ANTIGRAVITY),
	]);
});

/** Serves `HarnessesHere`: the machines are read as the caller, so each sees only theirs. */
function serveHere(host: FacetHost<PiRoamPrincipal>, prober: Prober): void {
	host.serve(
		HarnessesHere,
		({ workspace }, _principal, _admitted, self) => {
			const machines = self.get(Machines, { workspace });
			const version = self.writable(prober.version);
			const rows = self.derive([machines.machines], ([list]) => usable(list.rows));
			self.onLive(async (ctx) => {
				const stop = prober.listen(() => version.set(prober.version));
				ctx.abortSignal?.addEventListener("abort", stop, { once: true });
				version.set(prober.version);
			});
			return {
				machines: self.derive([rows, version], ([rows]) =>
					rows.map(({ machine, name }) => ({ machine, name, ...prober.there(machine) })),
				),
				check: async (_args, ctx) => {
					const watch = await machines.machines.watch(ctx);
					await watch.stop();
					await prober.probe(usable(watch.value.rows).map(({ machine }) => ({ machine, workspace })));
					return null;
				},
			};
		},
		{ admit: admitPresent },
	);
}

const PRESENT: Admission<Record<string, never>> = allow({});
const NOT_HERE: Admission<never> = deny("harnesses: not present in this workspace");

/** A person or an agent present in the workspace, as `Machines` admits. */
function admitPresent(
	{ workspace }: { readonly workspace: WorkspaceId },
	principal: PiRoamPrincipal,
	self: AdmitSelf,
): Watchable<Admission<Record<string, never>>> {
	const answers = givesTo(self, workspace, callerOfPrincipal(principal));
	return self.derive([answers], ([answers]) => (Object.hasOwn(answers, workspace) ? PRESENT : NOT_HERE));
}
