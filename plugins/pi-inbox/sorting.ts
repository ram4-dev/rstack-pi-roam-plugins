// Sorting on the server: whose it is, its clock while somebody has it on, and what the page asks.

import {
	allow,
	BACKGROUND_CONTEXT,
	type Ctx,
	constant,
	contribute,
	deny,
	type FacetHost,
	forbidden,
	int,
	invalid,
	method,
	obj,
	type PersonId,
	type PiRoamPrincipal,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, Things, workspaceServer } from "@earendil-works/pi-roam/v1/server";
import { Sorting, type SortingState } from "./contract.ts";
import { endEngine, engineOf } from "./engine.server.ts";
import { EnginePlace } from "./engine.ts";
import { type IncomingSource, IncomingSources } from "./incoming.ts";
import { messages } from "./messages.ts";
import { mayUse, offers, sortOne, whereTo } from "./model.ts";
import { inboxPlugin } from "./plugin.ts";
import { type Keep, NotSent, Sorter } from "./sorter.ts";
import { SorterStore, serveSorterStore } from "./sorter-store.ts";
import { world } from "./world.ts";

type Root = Ctx<PiRoamPrincipal>;
const EVERY_MS = 15_000;
const SETTLE_MS = 20_000;
const PEOPLE = constant(allow({}));
const NOBODY = constant(deny("inbox: a person's own"));
const Pulse = inboxPlugin.local("sorting-pulse", {
	version: 1,
	params: {},
	members: { beat: int(), up: method(obj({})) },
});
const OFF: Omit<SortingState, "beat"> = {
	...{ on: false, trouble: "", count: 0, micros: 0, provider: "", model: "", host: "" },
};

export function serveSorting(host: FacetHost<PiRoamPrincipal>): void {
	serveSorterStore(host);
	// Nobody but who it is made for sees it, and the Pi's owner, who sees all.
	workspaceServer(host, EnginePlace, { making: async () => ({ private: true }) });
	host.serve(IncomingSources, { compose: (table) => table.map(({ value }) => value) });
	host.serve(Pulse, (_params, self) => {
		const beat = self.writable(0);
		return {
			beat: self.derive([beat], ([value]) => value),
			up: async () => {
				beat.set(beat.value + 1);
				return null;
			},
		};
	});
	let running: Sorter | undefined;
	contribute(host, inboxPlugin.id("sorter"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const sources = self.registry(IncomingSources);
		self.onLive(async (ctx) => {
			// What is kept is kept, also as this stops.
			const store = <T>(fn: (kept: Awaited<ReturnType<typeof storeOf>>, root: Root) => Promise<T>) =>
				runtime.value.host.root(async (root) => fn(await storeOf(root), root), BACKGROUND_CONTEXT);
			const place = await runtime.value.host.root(piOf, ctx);
			const sorter = new Sorter({
				sources: (): readonly IncomingSource[] => sources.value ?? [],
				keep: keepOf(store),
				changed: () =>
					void runtime.value.host
						.root(async (root) => (await root.get(Pulse, {})).up({}, root), BACKGROUND_CONTEXT)
						.catch(() => undefined),
				heard: (error) => world().heard?.(error),
				settleMs: world().settle ?? SETTLE_MS,
				ask: ({ person, provider, model, host: agreed }, sent, signal, may) =>
					runtime.value.host.root(
						async (root) => {
							// They may have lost it since.
							if (!(await mayUse(person, place, root))) throw new NotSent("login");
							const of = { person, choice: { provider, model }, host: agreed, place };
							return sortOne(of, sent, signal, may, root);
						},
						withAbortSignal(signal, ctx),
					),
			});
			await sorter.start();
			running = sorter;
			// What turning it off couldn't take away.
			await runtime.value.host.root(async (root) => {
				for (const { person, on } of await (await storeOf(root)).settings({}, root))
					if (!on) await endEngine(person, root);
			}, ctx);
			const clock = setInterval(() => {
				if (sorter.busy) void sorter.look();
			}, world().every ?? EVERY_MS);
			try {
				await new Promise<void>((resolve) => {
					if (ctx.abortSignal?.aborted === true) resolve();
					ctx.abortSignal?.addEventListener("abort", () => resolve(), { once: true });
				});
			} finally {
				clearInterval(clock);
				if (running === sorter) running = undefined;
				sorter.stop();
			}
		});
	});

	host.serve(
		Sorting,
		(_params, principal, _admitted, self) => {
			if (principal.kind !== "person") throw forbidden("inbox: a person's own");
			const { person }: { person: PersonId } = principal;
			const pulse = self.get(Pulse, {});
			const runtime = self.registry(ServerRuntime);
			const now = (): Sorter => {
				if (running === undefined) throw invalid("args", "inbox: still starting");
				return running;
			};
			/** As the server, once it is known that these models are theirs to use. */
			const theirs = <T>(fn: (place: WorkspaceId, root: Root) => Promise<T>): Promise<T> =>
				runtime.value.host.root(async (root) => {
					const place = await piOf(root);
					if (!(await mayUse(person, place, root)))
						throw forbidden("inbox: you may not use the models here", {
							message: messages.message("sortNotYours"),
						});
					return fn(place, root);
				}, BACKGROUND_CONTEXT);
			return {
				sorting: self.derive([pulse.beat], ([beat]): SortingState => ({ ...(running?.view(person) ?? OFF), beat })),
				offers: () => theirs((place, root) => offers(place, root)),
				where: (choice) => theirs((place, root) => whereTo(place, choice, root)),
				turn: async ({ to }) => {
					// Off needs nobody's leave.
					// As it is pressed: whichever was last wins, however long the other takes.
					const press = now().press(person);
					if (to === undefined) {
						await now().turn(person, undefined, press);
						await runtime.value.host.root((root) => endEngine(person, root), BACKGROUND_CONTEXT);
					} else
						await theirs(async (place, root) => {
							// What they read and agreed to is where it goes, or it isn't on.
							if ((await whereTo(place, to, root)).host !== to.host)
								throw invalid("args", "inbox: it goes somewhere else now");
							await engineOf(person, to, root);
							await now().turn(person, to, press);
							// Turned off meanwhile.
							if (!now().view(person).on) await endEngine(person, root);
						});
					return null;
				},
				verdicts: () => now().verdicts(person),
				correct: async (of) => {
					await now().correct(person, of);
					return null;
				},
			};
		},
		{
			admit: (_params, principal) => (principal.kind === "person" ? PEOPLE : NOBODY),
			untraced: true,
		},
	);
}

const piOf = async (root: Root): Promise<WorkspaceId> => (await root.get(Things, {})).pi({}, root);
const storeOf = (root: Root) => root.get(SorterStore, {});
type Store = Awaited<ReturnType<typeof storeOf>>;
const keepOf = (store: <T>(fn: (kept: Store, root: Root) => Promise<T>) => Promise<T>): Keep => ({
	settings: () => store((kept, root) => kept.settings({}, root)),
	set: (row) => store(async (kept, root) => void (await kept.set(row, root))),
	all: (person) => store((kept, root) => kept.all({ person }, root)),
	keep: (person, row) => store(async (kept, root) => void (await kept.keep({ person, row }, root))),
	tell: (person, row, lessons) =>
		store(async (kept, root) => void (await kept.tell({ person, row, lessons: [...lessons] }, root))),
	spent: (person, day) => store((kept, root) => kept.spent({ person, day }, root)),
	spend: (person, day, spent) => store(async (kept, root) => void (await kept.spend({ person, day, spent }, root))),
	prune: (person, at) => store(async (kept, root) => void (await kept.prune({ person, at }, root))),
});
