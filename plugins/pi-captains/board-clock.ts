// The clock of the boards: one for the whole server. It reads what was merged in each linked repository, once for all
// the captains that have it, and hands each captain its own. With no board on, nothing is read.

import {
	type Context,
	type Ctx,
	contribute,
	epochNow,
	type FacetHost,
	idOf,
	type PiRoamPrincipal,
	reportError,
	SelectionList,
	ThingsList,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { relate } from "./board.ts";
import { BoardClock, BoardDesk, type BoardFacts } from "./board-contract.ts";
import { MARGIN_MS, onPoke } from "./board-desk.ts";
import { Captains, LogbookKind } from "./contract.ts";
import { GithubFailed, readMerged } from "./github-cli.ts";
import { sameRepo } from "./github-contract.ts";
import { captainsPlugin } from "./plugin.ts";

type Root = Ctx<PiRoamPrincipal>;

/** How often each repository is read. */
export const LOOK_MS = 3 * 60_000;
/** GitHub failing, twice as long each time, up to this; and at least so long once its limit is used up. */
const LATEST_MS = 60 * 60_000;
const LIMIT_MS = 30 * 60_000;
/** After the server started, and after a merge of the flock's own. */
const FIRST_MS = 45_000;
const SOON_MS = 3_000;

/** When each repository is read next, and how often in a row it failed. */
type Pace = { at: number; fails: number };

type Desk = {
	readonly home: WorkspaceId;
	readonly thing: string;
	readonly facts: BoardFacts;
};

class Clock {
	readonly #pace = new Map<string, Pace>();
	readonly #things = new Map<WorkspaceId, string>();
	#next = epochNow() + FIRST_MS;
	#poked = Promise.withResolvers<void>();
	#last: Promise<unknown> = Promise.resolve();

	poke(): void {
		const soon = epochNow() + SOON_MS;
		for (const pace of this.#pace.values()) if (pace.fails === 0) pace.at = Math.min(pace.at, soon);
		this.#next = Math.min(this.#next, soon);
		this.#poked.resolve();
		this.#poked = Promise.withResolvers<void>();
	}

	async run(ctx: Root): Promise<void> {
		for (;;) {
			const wait = this.#next - epochNow();
			if (wait > 0) {
				await Promise.race([this.#poked.promise, pause(wait, ctx)]);
				ctx.abortSignal?.throwIfAborted();
				continue;
			}
			this.#next = epochNow() + LOOK_MS;
			await this.look({ all: false, settled: false }, ctx).catch((error: unknown) => {
				ctx.abortSignal?.throwIfAborted();
				reportError("collies: the boards could not be looked at", error, ctx);
			});
		}
	}

	/** One look at a time. */
	look(how: { readonly all: boolean; readonly settled: boolean }, ctx: Root): Promise<void> {
		const turn = this.#last.then(() => this.#look(how, ctx));
		this.#last = turn.catch(() => undefined);
		return turn;
	}

	async #look({ all, settled }: { readonly all: boolean; readonly settled: boolean }, ctx: Root): Promise<void> {
		const desks: Desk[] = [];
		for (const home of await homes(ctx)) {
			const thing = this.#things.get(home) ?? (await logbookOf(home, ctx));
			if (thing === undefined) continue;
			this.#things.set(home, thing);
			desks.push({ home, thing, facts: await (await ctx.get(BoardDesk, { thing })).facts({}, ctx) });
		}
		const on = desks.filter(({ facts }) => facts.on && facts.aboard);
		const repos = new Map(on.flatMap(({ facts }) => facts.links).map((repo) => [repo.toLowerCase(), repo]));
		for (const [key, repo] of repos) {
			const pace = this.#pace.get(key) ?? { at: 0, fails: 0 };
			this.#pace.set(key, pace);
			if (!all && epochNow() < pace.at) continue;
			try {
				const whole = await this.#read(repo, desks, on, ctx);
				pace.fails = whole ? 0 : pace.fails + 1;
			} catch (error) {
				ctx.abortSignal?.throwIfAborted();
				pace.fails++;
				if (!(error instanceof GithubFailed)) reportError("collies: a repository's board went wrong", error, ctx);
				else if (error.problem.kind === "limit") pace.at = epochNow() + LIMIT_MS;
			}
			const wait = Math.min(LOOK_MS * 2 ** pace.fails, LATEST_MS);
			pace.at = Math.max(pace.fails === 0 ? 0 : pace.at, epochNow() + wait);
		}
		for (const { home, thing } of on) {
			try {
				const wait = await (await ctx.get(BoardDesk, { thing })).tell({ home, now: epochNow(), settled }, ctx);
				if (wait !== null) this.#next = Math.min(this.#next, epochNow() + wait);
			} catch (error) {
				// One that can't be told keeps nobody else waiting; it is kept for the next time.
				ctx.abortSignal?.throwIfAborted();
				reportError("collies: a collie could not be told of its board", error, ctx);
			}
		}
	}

	/** Reads `repo` and sees to what was merged there; whether all was. */
	async #read(repo: string, desks: readonly Desk[], on: readonly Desk[], ctx: Root): Promise<boolean> {
		const here: { readonly each: Desk; readonly from: number; readonly seen: ReadonlySet<number> }[] = [];
		for (const each of on.filter(({ facts }) => facts.links.some((link) => sameRepo(link, repo)))) {
			const known = each.facts.repos.find((kept) => sameRepo(kept.repo, repo));
			if (known === undefined) {
				await (await ctx.get(BoardDesk, { thing: each.thing })).begin({ repo, at: epochNow() }, ctx);
				continue;
			}
			const from = Math.max(known.from, known.since - MARGIN_MS);
			here.push({ each, from, seen: new Set(known.seen.map(({ number }) => number)) });
		}
		if (here.length === 0) return true;
		const merged = await readMerged(repo, Math.min(...here.map(({ from }) => from)));
		const facts = desks.map((each) => each.facts);
		let whole = true;
		for (const { each, from, seen } of here) {
			const desk = await ctx.get(BoardDesk, { thing: each.thing });
			const nothing: { number: number; at: number }[] = [];
			let upTo: number | null = null;
			let all = true;
			for (const pull of merged) {
				if (pull.at < from || seen.has(pull.number)) continue;
				const related = relate(pull, each.facts, facts);
				if (related === undefined) nothing.push({ number: pull.number, at: pull.at });
				else if (!(await desk.settle({ merged: pull, related }, ctx))) all = false;
				if (all) upTo = pull.at;
			}
			if (nothing.length > 0 || upTo !== null) await desk.pass({ repo, pulls: nothing, upTo }, ctx);
			whole &&= all;
		}
		return whole;
	}
}

/** The captains' places: an archived one is in no list. */
export async function homes(
	root: Root,
	screen: string = captainsPlugin.id("board-watch"),
): Promise<readonly WorkspaceId[]> {
	const pi = await (await root.get(Things, {})).pi({}, root);
	const held = await root.get(SelectionList, {
		screen,
		selection: Captains.name,
		workspace: pi,
	});
	const watch = await held.list.watch(root);
	watch.start(async () => {});
	try {
		while (held.list.value.moreAfter) await held.more(root);
		return held.list.value.rows.map((row) => row.row as WorkspaceId);
	} finally {
		await watch.stop();
	}
}

export async function logbookOf(home: WorkspaceId, root: Root): Promise<string | undefined> {
	const { list } = await root.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
	const { rows } = await until(list, () => true, root);
	const row = rows.findLast((each) => each.from === null);
	return row === undefined ? undefined : idOf(LogbookKind, row);
}

export async function pause(ms: number, context: Context): Promise<void> {
	const signal = context.abortSignal;
	await new Promise<void>((resolve) => {
		const done = () => {
			clearTimeout(timer);
			signal?.removeEventListener("abort", done);
			resolve();
		};
		const timer = setTimeout(done, ms);
		if (signal?.aborted === true) done();
		else signal?.addEventListener("abort", done, { once: true });
	});
}

export function serveBoardClock(host: FacetHost<PiRoamPrincipal>): void {
	const clock = new Clock();
	host.serve(BoardClock, () => ({
		look: async ({ settled }, ctx) => {
			await clock.look({ all: true, settled }, ctx);
			return null;
		},
	}));
	contribute(host, captainsPlugin.id("board-watch"), (self) => {
		const runtime = self.registry(ServerRuntime);
		self.onLive(async (ctx) => {
			const stop = onPoke(() => clock.poke());
			try {
				await runtime.value.host.root((root) => clock.run(root), ctx);
			} finally {
				stop();
			}
		});
	});
}
