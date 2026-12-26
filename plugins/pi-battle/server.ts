import { join } from "node:path";
import {
	allow,
	type Context,
	type Ctx,
	constant,
	contribute,
	defineFacet,
	deny,
	invalid,
	type PiRoamPrincipal,
	reportError,
	type SessionId,
} from "@earendil-works/pi-roam/v1";
import {
	Http,
	type HttpRequest,
	type HttpResponse,
	ServerRuntime,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { Arena } from "./arena.ts";
import { ArenaKind, Here } from "./contract.ts";
import { Dex, PICTURE_KINDS, type PictureKind, Unreachable } from "./dex.ts";
import { levelFor } from "./level.ts";
import { OWN_CHART, OWN_TYPES, ownTeam } from "./own.ts";
import { battlePlugin } from "./plugin.ts";
import { type Kind, type Person, type Playing, Store, serveStore } from "./store.ts";
import { type AllUsed, allUsed } from "./tokens.ts";

type Runtime = Pick<ServerRuntime, "host" | "cacheDir">;
/** A level moves slowly. */
const LEVELS_MS = 10 * 60_000;
export const PICTURES = battlePlugin.route("picture");

/** What runs while the plugin is on. Nothing in it does anything until somebody opens the game. */
class Running {
	readonly arena: Arena;
	readonly dex: Dex;
	readonly #host: Runtime["host"];
	readonly #context: Context;
	readonly #listeners = new Set<() => void>();
	readonly #makers = new Map<SessionId, string>();
	#used: { at: number; used: Promise<AllUsed> } | undefined;
	/** One write after another, in the order they were made. */
	#writes: Promise<unknown> = Promise.resolve();

	constructor({ host, cacheDir }: Runtime, context: Context) {
		this.#host = host;
		this.#context = context;
		this.dex = new Dex(join(cacheDir, "ram4.battle"));
		this.arena = new Arena({
			now: Date.now,
			random: Math.random,
			draw: (api) => this.#draw(api),
			put: (rows) => this.#write(async (store, ctx) => store.put({ rows: [...rows] }, ctx)),
			drop: (kind: Kind, id) => this.#write(async (store, ctx) => store.drop({ kind, id }, ctx)),
			today: () => new Date().toLocaleDateString("sv"),
			changed: () => {
				for (const listener of this.#listeners) listener();
			},
		});
	}
	async start(): Promise<void> {
		const [people, battles, settings] = await this.#host.root(async (ctx) => {
			const store = await ctx.get(Store, {});
			const of = async (kind: Kind) => (await store.all({ kind }, ctx)).map((body) => JSON.parse(body) as unknown);
			return [await of("person"), await of("battle"), await of("setting")];
		}, this.#context);
		this.arena.restore(people as Person[], battles as Playing[], (settings as { api: boolean }[])[0]?.api ?? false);
	}
	async stop(): Promise<void> {
		this.arena.close();
		await this.#writes;
	}
	listen(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	enter(person: string, name: string): void {
		this.arena.enter(person, name);
		const now = Date.now();
		if (this.#used === undefined || this.#used.at + LEVELS_MS < now)
			this.#used = { at: now, used: allUsed(this.#host, this.#makers, this.#context) };
		void this.#used.used.then((used) => this.arena.levels(used, levelFor));
	}

	async #draw(api: boolean) {
		const seed = Math.floor(Math.random() * 2 ** 31);
		if (api)
			try {
				return { team: await this.dex.team(seed), api: true };
			} catch (error) {
				if (!(error instanceof Unreachable)) reportError("battle: PokéAPI's answer was not understood", error);
				const kept = await this.dex.kept();
				if (kept.length > 1) {
					const team = await this.dex.team(seed, kept).catch(() => undefined);
					if (team !== undefined) return { team, api: true };
				}
			}
		return { team: { creatures: ownTeam(seed), types: { ...OWN_TYPES }, chart: OWN_CHART }, api: false };
	}
	#write(what: (store: Awaited<ReturnType<typeof storeOf>>, ctx: Ctx<PiRoamPrincipal>) => Promise<unknown>): void {
		this.#writes = this.#writes
			.then(() => this.#host.root(async (ctx) => what(await storeOf(ctx), ctx), this.#context))
			.catch((error) => {
				// Pi is stopping: what was kept until here is what there will be.
				if (this.#context.abortSignal?.aborted !== true)
					reportError("battle: something was not kept", error, this.#context);
			});
	}
}
const storeOf = (ctx: Ctx<PiRoamPrincipal>) => ctx.get(Store, {});

export default defineFacet((host) => {
	serveStore(host);
	let running: Running | undefined;
	const now = (): Running => {
		if (running === undefined) throw invalid("args", "battle: still starting");
		return running;
	};
	contribute(host, battlePlugin.id("server"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const present = self.derive([host.references(Here)], ([references]) => {
			const people: Record<string, string> = {};
			for (const { principal } of references)
				if (principal?.kind === "person") people[principal.person] = principal.name;
			return people;
		});
		self.onLive(async (ctx) => {
			const mine = new Running(runtime.value, ctx);
			await mine.start();
			const watch = await present.watch(ctx);
			const tell = (people: Record<string, string>) => {
				for (const [person, name] of Object.entries(people)) mine.enter(person, name);
				mine.arena.here(new Map(Object.entries(people)));
			};
			running = mine;
			tell(watch.value);
			watch.start(async (call) => {
				if (call.kind === "value") tell(call.value);
			});
			ctx.abortSignal?.addEventListener(
				"abort",
				() => {
					if (running === mine) running = undefined;
					void mine.stop();
				},
				{ once: true },
			);
		});
		self.contribute(Http, { routes: { [`GET ${PICTURES}/:id/:kind`]: { handler: picture } } });
	});

	/** A picture of PokéAPI's that is kept here: the browser asks nobody else for it. */
	const picture = async (request: HttpRequest, ctx: Ctx): Promise<HttpResponse> => {
		const kind = PICTURE_KINDS.find((each) => each === request.params.kind) as PictureKind | undefined;
		if (ctx.principal?.kind !== "person" || kind === undefined || running?.arena.api !== true)
			return { kind: "error", status: 404 };
		const bytes = await running.dex.picture(Number(request.params.id), kind);
		if (bytes === undefined) return { kind: "error", status: 404 };
		const mime = bytes[0] === 0x47 ? "image/gif" : "image/png";
		return {
			...{ kind: "bytes", mime, size: bytes.length, inline: true },
			headers: { "Cache-Control": "private, max-age=604800" },
			read: async (offset, length) => bytes.subarray(offset, offset + length),
		};
	};

	host.serve(
		Here,
		(_params, _principal, _admitted, self) => ({ here: self.derive([self.writable(true)], ([value]) => value) }),
		{
			admit: (_params, principal) => constant(principal.kind === "person" ? allow({}) : deny("battle: people only")),
		},
	);

	thingServer(host, ArenaKind, {
		implement: ({ caller, self }) => {
			const changes = self.writable(0);
			const person = caller.kind === "person" ? caller.person : "";
			self.onLive((ctx) => {
				const stop = now().listen(() => changes.set(changes.value + 1));
				ctx.abortSignal?.addEventListener("abort", stop, { once: true });
				changes.set(changes.value + 1);
			});
			const mine =
				<A>(act: (arena: Arena, args: A) => unknown) =>
				async (args: A) => {
					await act(now().arena, args);
					return null;
				};
			return {
				view: () => self.derive([changes], () => now().arena.viewOf(person)),
				clock: async () => Date.now(),
				draw: async () => {
					await now().arena.redraw(person);
					return null;
				},
				seek: mine<{ on: boolean }>((arena, { on }) => arena.seek(person, on)),
				ask: mine<{ person: string }>((arena, { person: to }) => arena.ask(person, to)),
				answer: mine<{ person: string; yes: boolean }>((arena, { person: from, yes }) =>
					arena.answer(person, from, yes),
				),
				machine: async () => {
					await now().arena.machine(person);
					return null;
				},
				choose: mine((arena, { match, turn, pick }) => arena.choose(person, match, turn, pick)),
				giveUp: mine((arena, { match }) => arena.giveUp(person, match)),
				again: mine((arena, { match }) => arena.again(person, match)),
				leave: mine((arena, { match }) => arena.leave(person, match)),
				useApi: mine((arena, { on }) => arena.useApi(on)),
			};
		},
	});
});
