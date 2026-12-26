import { join } from "node:path";
import {
	type Admission,
	type AdmitSelf,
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
	type ThingId,
	type Watchable,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { callerOfPrincipal, givesTo, ServerRuntime, thingServer } from "@earendil-works/pi-roam/v1/server";
import { Arena } from "./arena.ts";
import { ArenaKind, Here } from "./contract.ts";
import { Cancelled, Dex, Unreachable } from "./dex.ts";
import { levelFor } from "./level.ts";
import { battlePlugin } from "./plugin.ts";
import { type Kind, type Person, type Playing, personOf, playingOf, Store, serveStore } from "./store.ts";
import { type AllUsed, allUsed } from "./tokens.ts";

type Runtime = Pick<ServerRuntime, "host" | "cacheDir">;
/** A level moves slowly. */
const LEVELS_MS = 10 * 60_000;
/** The first draw is some forty short requests; one that takes longer is told as out of reach, and what came stays. */
const DRAW_MS = 60_000;
const NO_WORDS = { es: "", en: "" };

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
			draw: (wanted) => this.#draw(wanted),
			put: (rows) => this.#write(async (store, ctx) => store.put({ rows: [...rows] }, ctx)),
			drop: (kind: Kind, id) => this.#write(async (store, ctx) => store.drop({ kind, id }, ctx)),
			today: () => new Date().toLocaleDateString("sv"),
			changed: () => {
				for (const listener of this.#listeners) listener();
			},
			failed: (error) => this.#failed("something went wrong", error),
		});
	}
	/** What nobody waits for ends here: nothing of this plugin may stop Pi. */
	#failed(what: string, error: unknown): void {
		if (!this.#isStopping) reportError(`battle: ${what}`, error, this.#context);
	}
	get #isStopping(): boolean {
		return this.#context.abortSignal?.aborted === true;
	}
	async start(): Promise<void> {
		const [people, battles, setting] = await this.#host.root(async (ctx) => {
			const store = await ctx.get(Store, {});
			const of = async (kind: Kind) => (await store.all({ kind }, ctx)).flatMap((body) => this.#parsed(body));
			return [await of("person"), await of("battle"), await of("setting")];
		}, this.#context);
		const kept: Playing[] = [];
		for (const each of battles as Playing[]) {
			const playing = playingOf(each);
			if (playing !== undefined) kept.push(playing);
			else this.#write(async (store, ctx) => store.drop({ kind: "battle", id: each.id }, ctx));
		}
		// Of 0.1: whether PokéAPI's were played with.
		if (setting?.length) this.#write(async (store, ctx) => store.drop({ kind: "setting", id: "api" }, ctx));
		this.arena.restore((people as Person[]).map(personOf), kept);
	}
	/** One that can't be read is left where it is, and the rest is played with. */
	#parsed(body: string): unknown[] {
		try {
			return [JSON.parse(body) as unknown];
		} catch (error) {
			this.#failed("something kept could not be read", error);
			return [];
		}
	}
	stop(): void {
		this.arena.close();
		this.dex.close();
	}
	/** Who has the game open now. With nobody, nothing more is asked for. */
	here(people: ReadonlyMap<string, string>): void {
		if (people.size === 0) this.dex.cancel();
		this.arena.here(people);
		for (const [person, name] of people) this.enter(person, name);
	}
	listen(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	private enter(person: string, name: string): void {
		this.arena.enter(person, name);
		const now = Date.now();
		if (this.#used === undefined || this.#used.at + LEVELS_MS < now)
			this.#used = { at: now, used: allUsed(this.#host, this.#makers, this.#context) };
		this.#used.used
			.catch((error: unknown) => {
				this.#failed("the tokens could not be counted", error);
				return undefined;
			})
			.then((used) => this.arena.levels(used, levelFor))
			.catch((error: unknown) => this.#failed("the levels could not be told", error));
	}

	/** `undefined`: nobody wants it any more. */
	async #draw(wanted: () => boolean) {
		const seed = Math.floor(Math.random() * 2 ** 31);
		let isLate = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const late = new Promise<never>((_done, fail) => {
			timer = setTimeout(() => {
				isLate = true;
				fail(new Unreachable("it takes too long"));
			}, DRAW_MS);
		});
		const any = this.dex.team(seed, undefined, () => wanted() && !isLate);
		// Whichever comes second is nobody's.
		for (const each of [any, late]) each.catch(() => undefined);
		try {
			return await Promise.race([any, late]);
		} catch (error) {
			if (error instanceof Cancelled) return undefined;
			if (!(error instanceof Unreachable)) this.#failed("a team could not be drawn", error);
		} finally {
			clearTimeout(timer);
		}
		try {
			const kept = await this.dex.kept();
			return kept.length < 2 ? "unreachable" : await this.dex.team(seed, kept, wanted);
		} catch (error) {
			if (error instanceof Cancelled) return undefined;
			if (!(error instanceof Unreachable)) this.#failed("a team could not be drawn", error);
			return "unreachable";
		}
	}
	/** What an ability or an attack of one of theirs is. */
	async about(person: string, creature: number, move: number) {
		const called = this.arena.calledOf(person, creature, move);
		if (called === undefined) return { name: NO_WORDS, text: NO_WORDS, reached: true };
		this.dex.wake();
		try {
			const { name, about } = await this.dex.about(creature, called === "" ? undefined : called);
			return { name, text: about, reached: true };
		} catch (error) {
			if (!(error instanceof Unreachable)) this.#failed("a description could not be told", error);
			return { name: NO_WORDS, text: NO_WORDS, reached: false };
		}
	}
	#write(what: (store: Awaited<ReturnType<typeof storeOf>>, ctx: Ctx<PiRoamPrincipal>) => Promise<unknown>): void {
		this.#writes = this.#writes
			.then(() => this.#host.root(async (ctx) => what(await storeOf(ctx), ctx), this.#context))
			// Pi is stopping: what was kept until here is what there will be.
			.catch((error: unknown) => this.#failed("something was not kept", error));
	}
}
const storeOf = (ctx: Ctx<PiRoamPrincipal>) => ctx.get(Store, {});

const CANNOT_PLAY: Admission<never> = deny("battle: only who can play");
/** Whoever may play the arena, from where they open it: being there makes Pi draw a team for them. */
function admitPlayer(
	{ workspace, thing }: { readonly workspace: WorkspaceId; readonly thing: ThingId },
	principal: PiRoamPrincipal,
	self: AdmitSelf,
): Watchable<Admission<Record<string, never>>> {
	if (principal.kind !== "person") return constant(CANNOT_PLAY);
	return self.derive([givesTo(self, workspace, callerOfPrincipal(principal))], ([answers]) => {
		const arena = Object.hasOwn(answers, thing) ? answers[thing] : undefined;
		return arena?.kind === ArenaKind.name && arena.ticks.includes("play") ? allow({}) : CANNOT_PLAY;
	});
}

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
			const tell = (people: Record<string, string>) => mine.here(new Map(Object.entries(people)));
			running = mine;
			tell(watch.value);
			watch.start(async (call) => {
				if (call.kind === "value") tell(call.value);
			});
			ctx.abortSignal?.addEventListener(
				"abort",
				() => {
					if (running === mine) running = undefined;
					mine.stop();
				},
				{ once: true },
			);
		});
	});

	host.serve(
		Here,
		(_params, _principal, _admitted, self) => ({ here: self.derive([self.writable(true)], ([value]) => value) }),
		{ admit: admitPlayer },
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
				picture: async ({ id, kind }) => {
					const { dex } = now();
					// One that was called off is asked for again by whoever still wants it.
					const bytes = await dex.picture(id, kind).catch(() => undefined);
					return { data: bytes === undefined ? "" : Buffer.from(bytes).toString("base64") };
				},
				about: async ({ creature, move }) => now().about(person, creature, move),
				// What somebody asks for themselves is tried at once.
				askAgain: async () => {
					const { arena, dex } = now();
					dex.wake();
					await arena.retry(person);
					return null;
				},
				draw: async () => {
					now().dex.wake();
					await now().arena.redraw(person);
					return null;
				},
				seek: mine<{ on: boolean }>((arena, { on }) => arena.seek(person, on)),
				ask: mine<{ person: string }>((arena, { person: to }) => arena.ask(person, to)),
				answer: mine<{ person: string; yes: boolean }>((arena, { person: from, yes }) =>
					arena.answer(person, from, yes),
				),
				machine: async () => {
					now().dex.wake();
					await now().arena.machine(person);
					return null;
				},
				choose: mine((arena, { match, turn, pick }) => arena.choose(person, match, turn, pick)),
				giveUp: mine((arena, { match }) => arena.giveUp(person, match)),
				again: mine((arena, { match }) => arena.again(person, match)),
				leave: mine((arena, { match }) => arena.leave(person, match)),
			};
		},
	});
});
