// One captain's board on the server: whose pull request is whose, closing an issue whose work went in, and telling the
// captain once. All it is about to say is stored first, so a restart loses nothing and says nothing twice.

import {
	type Ctx,
	epochNow,
	type FacetHost,
	type IdOf,
	type PiRoamPrincipal,
	type Self,
	type SessionId,
	sessionOf,
	uuidv7,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { boardText, type OnBoard, openBoxes, pullsIn } from "./board.ts";
import {
	BoardDesk,
	type BoardFacts,
	BoardKept,
	type BoardNote,
	EMPTY_BOARD,
	type Merged,
	type PullSeen,
	type Related,
} from "./board-contract.ts";
import { type Book, CrewPosts, LogbookKind } from "./contract.ts";
import { GithubFailed, openPulls } from "./github-cli.ts";
import { parseRef, refOf, sameRepo } from "./github-contract.ts";
import { lines } from "./lines.ts";
import { Books, sessionsIn } from "./logbook.ts";
import { FROM_US } from "./owed.ts";
import { captainsPlugin } from "./plugin.ts";
import { stoppedNow } from "./signs-desk.ts";
import { trackerOf } from "./tracker.ts";

type Root = Ctx<PiRoamPrincipal>;

export const Boards = captainsPlugin.thingValue(LogbookKind, "board", {
	version: 1,
	schema: BoardKept,
	empty: EMPTY_BOARD,
});

/** What is merged while a repository is read may show a little later: that much is looked at again. */
export const MARGIN_MS = 10 * 60_000;
/** The captain is told once nothing new came for this long, or the oldest news is this old: one message for all. */
const SETTLED_MS = 2 * 60_000;
const LONGEST_MS = 10 * 60_000;
/** How often an issue GitHub doesn't let close is tried. */
const TRIES = 3;
const KEPT_PULLS = 200;
const KEPT = 100;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const nearest = <T>(all: readonly T[], most: number) => all.slice(-most);

/** Notes nobody woke the captain for pile up while it sleeps: the oldest go. */
const KEPT_NOTES = 200;
const without = (all: readonly BoardNote[], told: readonly BoardNote[]) =>
	all.filter((note) => !told.some(({ pull, issue }) => note.pull === pull && note.issue === issue));

/** What waits to be told goes to one place alone: the clock's message, or a report on its way. */
const telling = lines<string>();
let wake: (() => void) | undefined;
/** The clock looks again soon after `pokeBoard`, while it runs. */
export function onPoke(fn: () => void): () => void {
	wake = fn;
	return () => {
		if (wake === fn) wake = undefined;
	};
}
export const pokeBoard = () => wake?.();

export function boardOf(self: Self<PiRoamPrincipal>, thing: IdOf<typeof LogbookKind>) {
	const value = Boards.at(self, thing);
	const book = Books.at(self, thing);
	const tracking = trackerOf(self, thing);

	const change = (fn: (kept: BoardKept) => void, ctx: Root) =>
		value.update((kept) => {
			fn(kept);
			return kept;
		}, ctx);
	const now = async (ctx: Root): Promise<BoardKept> => {
		let kept = "";
		await change((all) => {
			kept = JSON.stringify(all);
		}, ctx);
		return JSON.parse(kept) as BoardKept;
	};
	/** The issues `session` is on, ended or not. */
	const issuesOf = (session: SessionId): string[] => [
		...tracking.links.value.value.work.filter((each) => each.session === session).map(({ ref }) => ref),
		...book.value.value.issues.filter((each) => each.session === session).map(({ id }) => String(id)),
	];

	/** Whether the issue is over, as last read; one nobody read is taken for open. */
	const ended = (issue: string, notes: readonly BoardNote[]): boolean => {
		if (notes.some((note) => same(note.issue, issue) && (note.what === "closed" || note.what === "wasClosed")))
			return true;
		if (!issue.includes("#")) {
			const own = book.value.value.issues.find(({ id }) => String(id) === issue);
			return own === undefined || own.status === "done";
		}
		return tracking.isOpen(issue) === false;
	};

	const words = async (
		notes: readonly BoardNote[],
		home: WorkspaceId,
		captain: SessionId,
		resting: SessionId | undefined,
		root: Root,
	): Promise<string | undefined> => {
		const wanted = new Set<string>(notes.flatMap(({ sessions }) => sessions));
		wanted.delete(captain);
		const sessions = (await sessionsIn(home, root)).flatMap((row): OnBoard[] => {
			const session = sessionOf(row.workspace);
			if (!wanted.has(session)) return [];
			const attention = row.presence.kind === "present" ? row.presence.attention : "none";
			return [
				{
					session,
					name: row.name,
					working: attention !== "none" && attention !== "failed" && session !== resting,
					on: issuesOf(session).filter((issue) => !ended(issue, notes)),
				},
			];
		});
		return boardText(notes, sessions);
	};

	/** Puts `notes` (none twice) on the board, and the pull request with what was seen to. */
	const keep = (merged: Merged, notes: readonly BoardNote[], ctx: Root) =>
		change((kept) => {
			const repo = kept.repos.find((each) => sameRepo(each.repo, merged.repo));
			if (repo === undefined || repo.seen.some(({ number }) => number === merged.number)) return;
			repo.seen.push({ number: merged.number, at: merged.at });
			kept.notes = nearest([...kept.notes, ...notes], KEPT_NOTES);
			kept.closing = kept.closing.filter(({ issue }) => !notes.some((note) => same(note.issue, issue)));
		}, ctx);

	const members = {
		facts: async (_args: Record<never, never>, ctx: Root): Promise<BoardFacts> => {
			const { on, pulls, merges, repos } = await now(ctx);
			const { captain, issues } = book.value.value;
			const links = tracking.links.value.value;
			return {
				...{ on, pulls, merges, repos },
				aboard: captain !== null,
				links: links.repos,
				work: [
					...links.work.map(({ ref, session }) => ({ issue: ref, session })),
					...issues.flatMap(({ id, session }) => (session === null ? [] : [{ issue: String(id), session }])),
				],
				made: links.creations.flatMap(({ repo, number }) => (number === null ? [] : [refOf(repo, number)])),
			};
		},
		begin: ({ repo, at }: { readonly repo: string; readonly at: number }, ctx: Root) =>
			change((kept) => {
				if (!kept.repos.some((each) => sameRepo(each.repo, repo)))
					kept.repos.push({ repo, from: at, since: at, seen: [] });
			}, ctx),
		pass: (
			{
				repo,
				pulls,
				upTo,
			}: {
				readonly repo: string;
				readonly pulls: readonly { readonly number: number; readonly at: number }[];
				readonly upTo: number | null;
			},
			ctx: Root,
		) =>
			change((kept) => {
				const at = kept.repos.find((each) => sameRepo(each.repo, repo));
				if (at === undefined) return;
				at.since = Math.max(at.since, upTo ?? 0);
				at.seen = [...at.seen, ...pulls].filter((each) => each.at >= at.since - MARGIN_MS);
			}, ctx),
		settle: async (
			{ merged, related }: { readonly merged: Merged; readonly related: Related },
			ctx: Root,
		): Promise<boolean> => {
			const pull = refOf(merged.repo, merged.number);
			const before = await now(ctx);
			const notes: BoardNote[] = [];
			for (const { id, doubt } of related.issues) {
				const moved = id.includes("#") ? undefined : tracking.movedTo(Number(id));
				const issue = moved ?? id;
				const sessions = [
					...tracking.links.value.value.work.filter(({ ref }) => same(ref, issue)).map(({ session }) => session),
					...book.value.value.issues.flatMap((each) =>
						String(each.id) === issue && each.session !== null ? [each.session] : [],
					),
					...(related.session === null ? [] : [related.session]),
				];
				const note = (what: BoardNote["what"], more: Partial<BoardNote> = {}) => {
					const itself = related.own || before.closes.some((each) => same(each, issue));
					const over = what === "closed" || what === "wasClosed";
					notes.push({
						...{ pull, issue, what, boxes: 0, pulls: [] },
						sessions: [...new Set(sessions)],
						quiet: over && (related.quiet || itself),
						own: what === "wasClosed" && itself,
						at: epochNow(),
						...more,
					});
				};
				const others = related.others.filter((each) => same(each.issue, id)).map((each) => each.pull);
				try {
					const state = issue.includes("#") ? await stateOf(issue, ctx) : localState(issue);
					if (state === "again") return false;
					if (state === "gone") {
						// Only its words said there was one.
						if (doubt === null) note("failed");
						continue;
					}
					const { boxes } = state;
					const ours = before.closing.some((each) => same(each.issue, issue));
					if (!state.open) {
						if (ours && issue.includes("#")) await close(issue, ctx).catch(() => undefined);
						note(ours ? "closed" : "wasClosed", { boxes: ours ? 0 : boxes });
						continue;
					}
					const rest = others.filter((each) => !state.known.some((known) => same(known, each)));
					const open = [
						...state.pulls.filter((each) => !same(each, pull)),
						...(rest.length === 0 ? [] : await openPulls(rest)),
					];
					if (doubt !== null) note("ask", { doubt, boxes });
					else if (boxes > 0) note("boxes", { boxes });
					else if (open.length > 0) note("pulls", { pulls: open });
					else {
						const tries = (before.closing.find((each) => same(each.issue, issue))?.tries ?? 0) + 1;
						// Said before it is done: a cut in between must not read as if someone else had closed it.
						await change((kept) => {
							kept.closing = [...kept.closing.filter((each) => !same(each.issue, issue)), { issue, tries }];
						}, ctx);
						try {
							await close(issue, ctx);
							note("closed");
						} catch (error) {
							if (tries < TRIES) return false;
							ctx.abortSignal?.throwIfAborted();
							note("failed");
							void error;
						}
					}
				} catch (error) {
					if (!(error instanceof GithubFailed)) throw error;
					return false;
				}
			}
			await keep(merged, notes, ctx);
			return true;
		},
		tell: (
			{ home, now: at, settled }: { readonly home: WorkspaceId; readonly now: number; readonly settled: boolean },
			ctx: Root,
		): Promise<number | null> =>
			telling(thing, async () => {
				const { captain } = book.value.value;
				if (captain === null) return null;
				const own = (await sessionsIn(home, ctx)).find(({ workspace }) => sessionOf(workspace) === captain);
				// Its own session is archived: it is told once a person restores it.
				if (own === undefined) return null;
				// Stopped, it stays so: what waits goes to it once somebody wrote to it.
				if (own.presence.kind === "present" && stoppedNow(own.presence)) return null;
				const { notes, sending } = await now(ctx);
				// Cut off while it was sent: the captain takes it once.
				if (sending !== null) await send(captain, sending, "followUp", ctx);
				if (notes.length === 0) return null;
				const working = own.presence.kind === "present" && own.presence.attention === "working";
				const quiet = notes.every((note) => note.quiet);
				// Asleep, and nothing to wake it for: it goes with the next report, or into its next run.
				if (quiet && !working) return null;
				const times = notes.map((note) => note.at);
				const due = Math.min(Math.max(...times) + SETTLED_MS, Math.min(...times) + LONGEST_MS);
				if (!settled && !quiet && at < due) return due - at;
				const text = await words(notes, home, captain, undefined, ctx);
				const next = text === undefined ? null : { id: uuidv7(), text };
				await change((kept) => {
					kept.notes = without(kept.notes, notes);
					kept.sending = next;
				}, ctx);
				if (next !== null) await send(captain, next, working ? "steer" : "followUp", ctx);
				return null;
			}),
	};

	const send = async (
		captain: SessionId,
		{ id, text }: { readonly id: string; readonly text: string },
		whenBusy: "steer" | "followUp",
		ctx: Root,
	) => {
		await (await ctx.get(SessionControl, { session: captain })).send(
			{
				text,
				author: { kind: "plugin", plugin: captainsPlugin.name, name: "Collies" },
				requestId: `board:${id}`,
				whenBusy,
			},
			ctx,
		);
		await change((kept) => {
			if (kept.sending?.id === id) kept.sending = null;
		}, ctx);
	};

	type State = {
		readonly open: boolean;
		readonly boxes: number;
		/** Its pull requests by GitHub: the open ones, and all. */
		readonly pulls: readonly string[];
		readonly known: readonly string[];
	};
	const stateOf = async (ref: string, ctx: Root): Promise<State | "again" | "gone"> => {
		const { repo, number } = parseRef(ref)!;
		const { detail, problem } = await tracking.read({ repo, number }, ctx);
		if (problem !== null)
			return ["notFound", "permission", "refused"].includes(problem.kind) ? "gone" : ("again" as const);
		return {
			open: detail!.issue.open,
			boxes: openBoxes(detail!.body),
			pulls: detail!.pulls.filter(({ state }) => state === "open" || state === "draft").map((each) => each.ref),
			known: detail!.pulls.map((each) => each.ref),
		};
	};
	const localState = (id: string): State | "gone" => {
		const own = book.value.value.issues.find((each) => String(each.id) === id);
		if (own === undefined) return "gone";
		const text = tracking.links.value.value.texts.find((each) => String(each.id) === id)?.text ?? "";
		return { open: own.status !== "done", boxes: openBoxes(text), pulls: [], known: [] };
	};
	const close = async (issue: string, ctx: Root): Promise<void> => {
		if (!issue.includes("#")) {
			await book.update((all: Book) => {
				const own = all.issues.find(({ id }) => String(id) === issue);
				if (own !== undefined) own.status = "done";
				return all;
			}, ctx);
			return;
		}
		const at = parseRef(issue)!;
		await tracking.change(at, { status: "done" }, ctx);
		await tracking.read(at, ctx);
	};

	return {
		value,
		members,
		turn: (on: boolean, ctx: Root) =>
			change((kept) => {
				if (kept.on === on) return;
				const at = epochNow();
				const { repos } = tracking.links.value.value;
				// What was merged while it was off is nobody's news.
				Object.assign(kept, {
					...EMPTY_BOARD,
					...{ on, pulls: kept.pulls, sending: kept.sending, told: kept.told },
					repos: on ? repos.map((repo) => ({ repo, from: at, since: at, seen: [] })) : [],
				});
			}, ctx),
		forget: (repo: string, ctx: Root) =>
			change((kept) => {
				kept.repos = kept.repos.filter((each) => !sameRepo(each.repo, repo));
			}, ctx),
		/** The captain's own `issue` closed one, or opened it again. */
		closed: (issue: string, done: boolean, ctx: Root) =>
			change((kept) => {
				kept.closes = nearest(
					[...kept.closes.filter((each) => !same(each, issue)), ...(done ? [issue] : [])],
					KEPT,
				);
			}, ctx),
		saw: async ({ what, repo, number }: PullSeen, session: SessionId, ctx: Root): Promise<void> => {
			const { captain } = book.value.value;
			const at = epochNow();
			if (what === "opened") {
				const linked = tracking.links.value.value.repos.find((each) => repo !== null && sameRepo(each, repo));
				if (linked === undefined || number === null || session === captain) return;
				const kept = { ref: refOf(linked, number), session, how: "opened" as const, issues: issuesOf(session), at };
				await change((all) => {
					all.pulls = nearest([...all.pulls.filter(({ ref }) => !same(ref, kept.ref)), kept], KEPT_PULLS);
				}, ctx);
				return;
			}
			if (session === captain)
				await change((all) => {
					all.merges = nearest([...all.merges, { repo, number, at }], KEPT);
				}, ctx);
			pokeBoard();
		},
		/** A report that names one pull request ties its session to it, if nothing better does. */
		reported: async (session: SessionId, text: string, root: Root): Promise<void> => {
			const named = pullsIn(text);
			const ref = named[0];
			if (ref === undefined || named.length > 1) return;
			if (!tracking.links.value.value.repos.some((each) => sameRepo(each, parseRef(ref)!.repo))) return;
			const issues = issuesOf(session);
			if (issues.length === 0) return;
			const role = (await (await root.get(CrewPosts, {})).all({}, root)).find((each) => each.session === session);
			// Who checks a pull request names it too.
			if (role !== undefined && role.role !== "worker") return;
			await change((all) => {
				if (all.pulls.some((each) => same(each.ref, ref))) return;
				all.pulls = nearest([...all.pulls, { ref, session, how: "reported", issues, at: epochNow() }], KEPT_PULLS);
			}, root);
		},
		/** What waits, to go to the captain with the report of `run`; the same for the same run. */
		withReport: (run: string, session: SessionId, root: Root): Promise<string> =>
			telling(thing, async () => {
				const { home, captain } = book.value.value;
				const { notes, told } = await now(root);
				if (told?.run === run) return told.text;
				if (notes.length === 0 || home === null || captain === null) return "";
				const text = await words(notes, home, captain, session, root);
				const added = text === undefined ? "" : `\n\n---\n${FROM_US} ${text}`;
				await change((kept) => {
					kept.notes = without(kept.notes, notes);
					kept.told = { run, text: added };
				}, root);
				return added;
			}),
	};
}

export function serveBoardDesk(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(BoardDesk, ({ thing }, self) => boardOf(self, thing as IdOf<typeof LogbookKind>).members);
}
