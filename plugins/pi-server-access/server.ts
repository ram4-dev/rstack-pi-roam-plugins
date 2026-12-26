import {
	allow,
	type Ctx,
	constant,
	contribute,
	defineFacet,
	deny,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	reportError,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, People, ServerRuntime, serveSelections, thingServer } from "@earendil-works/pi-roam/v1/server";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { Access, Asking, DeskKind, type View } from "./contract.ts";
import { AllSessions, EMPTY, Guard } from "./guard.ts";
import { over, soon } from "./limits.ts";
import { AllMcp } from "./mcp.ts";
import { accessPlugin } from "./plugin.ts";
import { serveStore } from "./store.ts";

type Root = Ctx<PiRoamPrincipal>;

/** What nothing tells of (a program that ended, a terminal) is seen this often while someone looks. */
const LOOKED_AT_MS = 3_000;

export default defineFacet((host) => {
	serveStore(host);
	serveSelections(host, [AllSessions, AllMcp]);
	let ours: Guard | undefined;
	const guard = (): Guard => {
		if (ours === undefined) throw invalid("args", "server access: still starting");
		return ours;
	};

	contribute(host, accessPlugin.id("guard"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const mine = new Guard(() => runtime.value);
		ours = mine;
		self.contribute(SessionRemoved, (session) => mine.forget(session));
		self.onLive((ctx) => {
			// Its own: Pi's start waits for nobody's session.
			void runtime.value.host
				.root((root) => mine.run(root), ctx)
				.catch((error) => {
					if (!over(ctx)) reportError("server access: nobody watches over new sessions", error, ctx);
				});
			return Promise.resolve();
		});
	});

	thingServer(host, DeskKind, {
		implement: ({ self }) => {
			const here = self.writable(true);
			return { here: () => self.derive([here], ([value]) => value) };
		},
	});

	host.serve(
		Access,
		(_params, principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			const view = self.writable<View>(EMPTY);
			const nameOf = async (root: Root): Promise<string> => {
				if (principal.kind !== "person") throw forbidden("server access: a person's alone");
				const { person, name } = principal;
				return name !== "" ? name : ((await (await root.get(People, {})).named({ person }, root))?.name ?? "");
			};
			const asServer = <T>(fn: (root: Root) => Promise<T>, ctx: Root): Promise<T> =>
				runtime.value.host.root(fn, ctx) as Promise<T>;
			const act = (fn: (who: string) => Promise<void>) => async (ctx: Root) => {
				await asServer(async (root) => {
					try {
						await fn(await nameOf(root));
					} finally {
						view.set(await guard().view());
					}
				}, ctx);
				return null;
			};
			self.onLive((ctx) => {
				void (async () => {
					let poke: () => void = () => undefined;
					const stop = guard().listen(() => poke());
					ctx.abortSignal?.addEventListener("abort", stop, { once: true });
					while (!over(ctx)) {
						const poked = new Promise<void>((resolve) => {
							poke = resolve;
						});
						try {
							view.set(await guard().view());
						} catch (error) {
							if (over(ctx)) return;
							reportError("server access: who may use the machine can't be read", error, ctx);
							view.set({ ...view.value, trouble: error instanceof Error ? error.message : String(error) });
						}
						await Promise.race([poked, soon(LOOKED_AT_MS, ctx)]);
						// Many at once are told together.
						await soon(250, ctx);
					}
				})();
				return Promise.resolve();
			});
			return {
				view: self.derive([view], ([value]) => value),
				preview: ({ sessions }) => guard().preview(sessions),
				cut: ({ sessions, lower }, ctx) => act((who) => guard().cut(sessions, lower, who))(ctx),
				cutAll: ({ lower }, ctx) => act((who) => guard().cutAll(lower, who))(ctx),
				give: ({ session }, ctx) => act((who) => guard().give(session, who))(ctx),
				restore: (_args, ctx) => act((who) => guard().restore(who))(ctx),
				mcpOn: ({ server }, ctx) => act(() => guard().mcpOn(server))(ctx),
				end: ({ id }, ctx) => act((who) => guard().end(id, who))(ctx),
			};
		},
		{ admit: admitOwner },
	);

	host.serve(
		Asking,
		(_params, _principal, { session }) => ({ may: async ({ workspace }) => guard().mayAsk(session, workspace) }),
		{
			admit: (_params, principal) =>
				constant(
					principal.kind === "worker"
						? allow({ session: principal.session })
						: deny("server access: a session's worker only"),
				),
		},
	);
});
