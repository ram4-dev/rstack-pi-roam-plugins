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
import { AllSessions, type By, EMPTY, Guard } from "./guard.ts";
import { loanMs, over, soon } from "./limits.ts";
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
		self.contribute(SessionRemoved, (session, root) => mine.forget(session, root));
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
			const by = async (root: Root): Promise<By> => {
				if (principal.kind !== "person") throw forbidden("server access: a person's alone");
				const name = principal.name !== "" ? principal.name : "";
				return { person: principal.person, name: name || (await nameOf(principal, root)) };
			};
			const asServer = <T>(fn: (root: Root) => Promise<T>, ctx: Root): Promise<T> =>
				runtime.value.host.root(fn, ctx) as Promise<T>;
			const act = (fn: (who: By) => Promise<void>) => async (ctx: Root) => {
				await asServer(async (root) => {
					try {
						await fn(await by(root));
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
				give: ({ session, admin }, ctx) => act((who) => guard().give(session, { admin, ms: 0 }, who))(ctx),
				restore: (_args, ctx) => act((who) => guard().restore(who))(ctx),
				giveAll: (_args, ctx) => act((who) => guard().giveAll(who))(ctx),
				lend: ({ session }, ctx) => act((who) => guard().give(session, { admin: false, ms: loanMs() }, who))(ctx),
				setNew: ({ newOnes }, ctx) => act((who) => guard().setNew(newOnes, who))(ctx),
				end: ({ id }, ctx) => act((who) => guard().end(id, who))(ctx),
			};
		},
		{ admit: admitOwner },
	);

	host.serve(
		Asking,
		(_params, _principal, { session }, self) => {
			const runtime = self.registry(ServerRuntime);
			return {
				may: ({ workspace }, ctx) =>
					runtime.value.host.root((root) => guard().mayAsk(session, workspace, root), ctx) as Promise<boolean>,
			};
		},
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

async function nameOf({ person }: { person: By["person"] }, root: Root): Promise<string> {
	return (await (await root.get(People, {})).named({ person }, root))?.name ?? "";
}
