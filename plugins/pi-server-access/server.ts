import {
	allow,
	type Context,
	type Ctx,
	constant,
	contribute,
	defineFacet,
	deny,
	forbidden,
	invalid,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	reportError,
	SelectionList,
	ShareList,
	until,
} from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import {
	admitOwner,
	OneThing,
	People,
	ServerRuntime,
	serveSelections,
	Things,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { Access, Asking, DeskKind, type View } from "./contract.ts";
import { AllSessions, type By, EMPTY, Guard, loanEnd } from "./guard.ts";
import { accessPlugin } from "./plugin.ts";
import { serveStore } from "./store.ts";

type Root = Ctx<PiRoamPrincipal>;

/** What nothing tells of (a program that ended, a role written by hand) is seen this often: while someone looks, and not. */
const LOOKED_AT_MS = 3_000;
const ALONE_MS = 20_000;

const over = (context: Context): boolean => context.abortSignal?.aborted === true;
const soon = (ms: number, context: Context) =>
	new Promise<void>((resolve) => {
		const end = () => {
			clearTimeout(timer);
			resolve();
		};
		const timer = setTimeout(end, Math.max(0, ms));
		context.abortSignal?.addEventListener("abort", end, { once: true });
	});

export default defineFacet((host) => {
	serveStore(host);
	serveSelections(host, [AllSessions]);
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
				.root((root) => watchOver(mine, runtime.value, root), ctx)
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
			const act = (fn: (who: By, root: Root) => Promise<void>) => async (ctx: Root) => {
				await asServer(async (root) => {
					try {
						await fn(await by(root), root);
					} finally {
						view.set(await guard().view(root));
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
							view.set(await asServer((root) => guard().view(root), ctx as Root));
						} catch (error) {
							if (over(ctx)) return;
							reportError("server access: who may use the machine can't be read", error, ctx);
							view.set({ ...view.value, trouble: error instanceof Error ? error.message : String(error) });
						}
						await Promise.race([poked, soon(LOOKED_AT_MS, ctx)]);
					}
				})();
				return Promise.resolve();
			});
			return {
				view: self.derive([view], ([value]) => value),
				preview: ({ sessions }, ctx) => asServer((root) => guard().preview(sessions, root), ctx),
				cut: ({ session, lower }, ctx) => act((who, root) => guard().cut(session, lower, who, root))(ctx),
				cutAll: ({ lower }, ctx) => act((who, root) => guard().cutAll(lower, who, root))(ctx),
				give: ({ session, admin }, ctx) =>
					act((who, root) => guard().give(session, { admin, until: 0 }, who, root))(ctx),
				restore: (_args, ctx) => act((who, root) => guard().restore(who, root))(ctx),
				giveAll: (_args, ctx) => act((who, root) => guard().giveAll(who, root))(ctx),
				lend: ({ session }, ctx) =>
					act((who, root) => guard().give(session, { admin: false, until: loanEnd() }, who, root))(ctx),
				setNew: ({ newOnes }, ctx) => act((who, root) => guard().setNew(newOnes, who, root))(ctx),
				end: ({ id }, ctx) => act((who, root) => guard().end(id, who, root))(ctx),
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

/** Until the plugin goes: looks again whenever a session or a role on the machine changes, and when a loan ends. */
async function watchOver(guard: Guard, runtime: ServerRuntime, root: Root): Promise<void> {
	let poke: () => void = () => undefined;
	let stirred = false;
	const stir = () => {
		stirred = true;
		poke();
	};
	const list = await root.get(SelectionList, {
		screen: accessPlugin.id("watch"),
		selection: AllSessions.name,
		workspace: PI_WORKSPACE,
	});
	const sessions = await list.list.watch(root);
	sessions.start(async () => stir());
	const things = await root.get(Things, {});
	const person = await things.owner({}, root);
	const pi = await things.pi({}, root);
	const { thing } = await root.get(OneThing, { kind: ThisDevice.name });
	const device = await until(thing, (id) => id !== "", root);
	void runtime.host
		.root(
			async (own) => {
				const watch = await (await own.get(ShareList, { workspace: pi, thing: device as never })).list.watch(own);
				watch.start(async () => stir());
				await new Promise<void>((resolve) =>
					own.abortSignal?.addEventListener("abort", () => resolve(), { once: true }),
				);
			},
			root,
			{ principal: { kind: "person", person, name: "" } },
		)
		.catch((error) => {
			if (!over(root)) reportError("server access: roles on the machine are seen late", error, root);
		});
	while (!over(root)) {
		const poked = new Promise<void>((resolve) => {
			poke = resolve;
		});
		stirred = false;
		let next = Number.POSITIVE_INFINITY;
		try {
			next = await guard.sweep(root);
		} catch (error) {
			if (over(root)) return;
			reportError("server access: who may use the machine was not looked at", error, root);
		}
		if (stirred) continue;
		await Promise.race([poked, soon(Math.min(ALONE_MS, next - Date.now()), root)]);
	}
}
