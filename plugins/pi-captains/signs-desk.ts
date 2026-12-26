// The sessions of one collie's flock that have work, on the server: whether Pi still sees signs of it, and the one
// message to the collie when it doesn't. A session is asked nothing, and no process is started to look.

import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import {
	arr,
	bool,
	type Ctx,
	EpochMs,
	epochNow,
	type IdOf,
	idOf,
	int,
	nul,
	obj,
	type PiRoamPrincipal,
	reportError,
	type Self,
	SessionId,
	type Static,
	sessionOf,
	str,
	ThingsList,
	union,
	until,
	uuidv7,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, type WorkerRunner } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { LogbookKind } from "./contract.ts";
import { Books, sessionsIn } from "./logbook.ts";
import { MINUTE } from "./minute.ts";
import { CollieEar, DEFAULT_SILENT } from "./owed-contract.ts";
import { inTime } from "./places.ts";
import { captainsPlugin } from "./plugin.ts";
import { type Did, fellText, type Known, LARGE_MB, lastOf, noSign, signsText, type Unseen } from "./signs.ts";

type Root = Ctx<PiRoamPrincipal>;

const Kept = obj({
	/** In minutes; 0: never told. */
	silent: int(),
	/** What each was given and hasn't reported on yet. */
	given: arr(obj({ session: SessionId, at: EpochMs })),
	/** Told already, by the newest sign there was then: with a newer one it may be told again. */
	told: arr(obj({ session: SessionId, last: EpochMs })),
	/** Whether a fallen one is started again, and which were: `told`: its collie heard what came of it. */
	lift: bool(),
	lifted: arr(obj({ session: SessionId, at: EpochMs, was: str(), told: bool() })),
	/** Those it was told have a very large conversation. */
	large: arr(SessionId),
	/** On its way to the collie: sent again after a cut, it is placed once. */
	sending: union([obj({ id: str(), text: str() }), nul()]),
});
type Kept = Static<typeof Kept>;
/** Apart from the rest: an older version of the plugin leaves it be. */
export const Signs = captainsPlugin.thingValue(LogbookKind, "signs", {
	version: 1,
	schema: Kept,
	empty: { silent: DEFAULT_SILENT, given: [], told: [], lift: true, lifted: [], large: [], sending: null },
});

const LOOK_MS = 5 * MINUTE;
/** Pi starts a fallen process again by itself where somebody watches it, and all of them after a restart: so long. */
const FALLEN_MS = 5 * MINUTE;
/** Started again, it is given so long to show whether it stays up; and within the hour it isn't started twice. */
const PROVED_MS = 2 * MINUTE;
const HOUR_MS = 60 * MINUTE;
/** Of all the collies' together, one is started in so long: many that fell at once would take the server down again. */
const APART_MS = MINUTE;
let liftedLast = Number.NEGATIVE_INFINITY;
/** How long what came of one waits for the others that fell with it, to be told in one message. */
const TOGETHER_MS = 20 * MINUTE;
/** Since when each was seen down. */
const downAt = new Map<SessionId, number>();
/** Those that could not be read, so that it is reported once. */
const unread = new Set<SessionId>();

/** Whether its newest run was stopped, and nobody wrote to it since. */
export const stoppedNow = (own: {
	readonly attention: string;
	readonly summary?: { readonly run?: unknown } | null | undefined;
}) => own.attention === "none" && own.summary?.run === "stopped";

/** What the agents of `session` do, as its process last said, and the time of their newest entry (`null`: none yet). */
export async function conversationsOf(session: SessionId, root: Root) {
	const { list } = await root.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
	const { rows } = await until(list, (all) => all.rows.length > 0, root);
	const agent = await root.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
	const { rows: conversations } = await until(agent.conversations, () => true, root);
	const newest = Math.max(0, ...conversations.map(({ lastActivityAt }) => lastActivityAt));
	return { conversations, lastEntryAt: newest === 0 ? null : (newest as EpochMs) };
}

/** What a session's process keeps in `folder`, in MB, by its files' sizes alone; `null`: it can't be told. */
async function sizeOf(folder: string): Promise<number | null> {
	try {
		const files = (await readdir(folder, { withFileTypes: true })).filter((each) => each.isFile());
		const sizes = await Promise.all(files.map(async ({ name }) => (await stat(join(folder, name))).size));
		return Math.round(sizes.reduce((sum, size) => sum + size, 0) / 1024 ** 2);
	} catch {
		return null;
	}
}

/** The process of `session`, as Pi's runner has it now. */
export function processOf(runner: WorkerRunner | undefined, session: SessionId): Pick<Known, "process" | "why"> {
	const state = runner?.state()[session];
	if (state?.status === "failed") return { process: "failed", why: state.reason };
	return { process: runner !== undefined && state === undefined ? "none" : "up", why: "" };
}

export function signsOf(self: Self<PiRoamPrincipal>, thing: IdOf<typeof LogbookKind>) {
	const value = Signs.at(self, thing);
	const book = Books.at(self, thing);
	const runtime = self.registry(ServerRuntime);
	const change = async <T>(fn: (kept: Kept) => T, ctx: Root): Promise<T> => {
		let said: string | undefined;
		await value.update((kept) => {
			said = JSON.stringify(fn(kept));
			return kept;
		}, ctx);
		return (said === undefined ? undefined : JSON.parse(said)) as T;
	};
	const asServer = <T>(work: (root: Root) => Promise<T>, ctx: Root): Promise<T> =>
		inTime((context) => runtime.value.host.root(work, context), ctx);

	/** As the server has it: nothing here reaches the session's process. */
	const known = (session: SessionId, given: number | null, ctx: Root): Promise<Known> =>
		asServer(async (root) => {
			const { conversations } = await conversationsOf(session, root);
			return {
				given,
				busy: conversations.flatMap(({ run, lastActivityAt }) => {
					if (run.kind !== "busy") return [];
					const step = run.work?.step;
					return [
						{
							startedAt: run.work?.startedAt ?? 0,
							lastAt: lastActivityAt,
							step: step?.kind ?? "working",
							tools: step?.kind === "tools" ? step.names : [],
						},
					];
				}),
				...processOf(await runtime.value.runner(root), session),
				sizeMb: await sizeOf(join(runtime.value.dataDir, "workers", session)),
			};
		}, ctx);

	/** Asks `session` anything, which starts its process if there is none; why it can't answer, `null`: it does. */
	const unopened = async (session: SessionId, ctx: Root): Promise<string | null> => {
		try {
			await asServer(async (root) => (await root.get(CollieEar, { session })).fates({ ids: [] }, root), ctx);
			return null;
		} catch (error) {
			ctx.abortSignal?.throwIfAborted();
			return error instanceof Error ? error.message.slice(0, 200) : "";
		}
	};

	const send = async (captain: SessionId, { id, text }: { readonly id: string; readonly text: string }, ctx: Root) => {
		await asServer(async (root) => {
			const author = { kind: "plugin", plugin: captainsPlugin.name, name: "Collies" } as const;
			await (await root.get(SessionControl, { session: captain })).send(
				{ text, author, requestId: `signs:${id}`, whenBusy: "followUp" },
				root,
			);
		}, ctx);
		await change((kept) => {
			if (kept.sending?.id === id) kept.sending = null;
		}, ctx);
	};

	return {
		value,
		/** `session` was given work: signs of it are looked for until it reported on it and rests. */
		gave: (session: SessionId, ctx: Root) =>
			change((kept) => {
				kept.given = [...kept.given.filter((each) => each.session !== session), { session, at: epochNow() }];
			}, ctx),
		set: (to: { readonly silent?: number | undefined; readonly lift?: boolean | undefined }, ctx: Root) =>
			change((kept) => {
				kept.silent = to.silent ?? kept.silent;
				kept.lift = to.lift ?? kept.lift;
			}, ctx),
		/** Does what is due at `now`; how long until the next look, `null`: nobody has work. */
		look: async (home: WorkspaceId, now: EpochMs, ctx: Root): Promise<number | null> => {
			const { captain } = book.value.value;
			const kept = value.value.value;
			if (captain === null || kept.silent === 0) return null;
			const flock = new Map((await sessionsIn(home, ctx)).map((row) => [sessionOf(row.workspace), row] as const));
			// Put away, all of it or the collie alone: nobody to tell.
			const own = flock.get(captain)?.presence;
			if (!flock.delete(captain)) return kept.given.length === 0 ? null : 60 * MINUTE;
			// Stopped, nothing of this starts it again: it is told once somebody wrote to it. Its flock works on.
			const mute = own?.kind === "present" && stoppedNow(own);
			if (kept.sending !== null && !mute) await send(captain, kept.sending, ctx);
			const given = new Map(kept.given.map(({ session, at }) => [session, at]));
			// A report may be of the run before what it was given last: what it does then says the rest.
			const reports = new Map(book.value.value.reports.map(({ session, at }) => [session, at]));
			const owes = (session: SessionId) => {
				const at = given.get(session);
				return at === undefined || (reports.get(session) ?? 0) >= at ? null : at;
			};
			const over = new Set<SessionId>();
			const lifted = new Map(kept.lifted.map((each) => [each.session, each]));
			const lifts: { session: SessionId; was: string }[] = [];
			/** Started again, with what came of it not known yet; or waiting for their turn. */
			let unproved = 0;
			const proved: { readonly at: number; readonly tell: () => Promise<void> }[] = [];
			const at = [...flock].filter(
				([session, { presence }]) =>
					given.has(session) ||
					lifted.get(session)?.told === false ||
					(presence.kind === "present" && presence.attention === "working"),
			);
			const after = kept.silent * MINUTE;
			const waits: number[] = [];
			const unseen: Unseen[] = [];
			const told = new Map(kept.told.map(({ session, last }) => [session, last]));
			const all = await Promise.all(
				at.map(async ([session, { name }]) => ({
					session,
					name,
					known: await known(session, owes(session), ctx).catch((error: unknown) => {
						ctx.abortSignal?.throwIfAborted();
						if (!unread.has(session)) reportError("collies: what a session does could not be read", error, ctx);
						unread.add(session);
						return undefined;
					}),
				})),
			);
			for (const { session, name, known } of all) {
				// Nothing is said of what isn't known.
				if (known === undefined) {
					waits.push(LOOK_MS);
					continue;
				}
				unread.delete(session);
				const sign = noSign(known, now, after);
				if (sign?.kind !== "down") downAt.delete(session);
				const last = lifted.get(session);
				if (last?.told === false) {
					const left = last.at + PROVED_MS - now;
					if (left > 0) {
						unproved++;
						waits.push(left);
					} else if (mute) waits.push(LOOK_MS);
					else {
						const tell = async () => {
							const { was } = last;
							const why = sign?.kind === "down" || known.busy.length === 0 ? null : await unopened(session, ctx);
							const did: Did =
								sign?.kind === "down"
									? { kind: "fellAgain", was }
									: why === null
										? { kind: "goesOn", was }
										: { kind: "unopened", was, why };
							const seen = { kind: sign?.kind ?? "still", last: lastOf(known) || last.at };
							unseen.push({ session, name, known, sign: seen, did });
						};
						proved.push({ at: last.at, tell });
						waits.push(LOOK_MS);
					}
					continue;
				}
				if (known.busy.length === 0 && known.given === null) {
					// It rests. What waited in its queue starts at once.
					if (now - (reports.get(session) ?? 0) < 2 * MINUTE) waits.push(MINUTE);
					else over.add(session);
				} else if (sign === undefined) {
					const left = after - (now - lastOf(known));
					waits.push(left > 0 ? Math.max(MINUTE, Math.min(LOOK_MS, left)) : LOOK_MS);
				}
				// Said once: until there is a newer sign it is looked at, not told.
				else if (told.get(session) === sign.last) waits.push(LOOK_MS);
				else {
					if (sign.kind === "down") {
						const since = downAt.get(session) ?? now;
						downAt.set(session, since);
						if (now - since < FALLEN_MS) {
							unproved++;
							waits.push(FALLEN_MS - (now - since));
							continue;
						}
					}
					const again = last !== undefined && now - last.at < HOUR_MS;
					if (sign.kind === "down" && kept.lift && !again) {
						unproved++;
						const turn = APART_MS - Math.abs(now - liftedLast);
						if (turn > 0) waits.push(turn);
						else {
							// Taken before anything is awaited: no other collie's look takes it too.
							liftedLast = now;
							lifts.push({ session, was: fellText(known) });
							waits.push(APART_MS);
						}
					} else if (mute) waits.push(LOOK_MS);
					else
						unseen.push({
							...{ session, name, sign, known },
							did: sign.kind === "down" && again && kept.lift ? { kind: "left" } : undefined,
						});
				}
			}
			const together = unproved > 0 && proved.every(({ at }) => now - at < TOGETHER_MS);
			if (proved.length > 0 && together) waits.push(MINUTE);
			else for (const { tell } of proved) await tell();
			for (const session of downAt.keys())
				if (flock.has(session) && !at.some(([one]) => one === session)) downAt.delete(session);
			const isLifted = (session: SessionId) => lifts.some((each) => each.session === session);
			const large = mute
				? []
				: all.flatMap(({ session, name, known }) =>
						known?.sizeMb != null && known.sizeMb >= LARGE_MB && !kept.large.includes(session)
							? [{ session, name, sizeMb: known.sizeMb }]
							: [],
					);
			const sending =
				unseen.length + large.length === 0 ? null : { id: uuidv7(), text: signsText(unseen, large, now) };
			await change((kept) => {
				kept.given = kept.given.filter(
					({ session, at }) =>
						// Given more meanwhile, it is looked at anew.
						given.get(session) !== at ||
						(flock.has(session) &&
							!over.has(session) &&
							!unseen.some((each) => each.session === session && each.sign.kind === "quiet")),
				);
				kept.told = [
					...kept.told.filter(
						({ session }) =>
							at.some(([one]) => one === session) && !unseen.some((each) => each.session === session),
					),
					// Of one that goes on, what comes next is news.
					...unseen
						.filter(({ did }) => did?.kind !== "goesOn")
						.map(({ session, sign }) => ({ session, last: sign.last as EpochMs })),
				];
				// Kept before they are started: cut off in between, what came of it is looked at all the same.
				kept.lifted = [
					...kept.lifted
						.filter(
							({ session, at, told }) =>
								flock.has(session) && (!told || now - at < HOUR_MS) && !isLifted(session),
						)
						.map((each) =>
							unseen.some(({ session, did }) => session === each.session && did !== undefined)
								? { ...each, told: true }
								: each,
						),
					...lifts.map((each) => ({ ...each, at: now, told: false })),
				];
				kept.large = [...kept.large.filter((each) => flock.has(each)), ...large.map(({ session }) => session)];
				if (sending !== null) kept.sending = sending;
			}, ctx);
			for (const { session } of lifts) {
				downAt.delete(session);
				// Asked anything, its process starts and goes on with its work. Whether it does is seen at the next look.
				await unopened(session, ctx);
			}
			if (sending !== null) {
				await send(captain, sending, ctx);
				waits.push(LOOK_MS);
			}
			return waits.length === 0 ? null : Math.min(...waits);
		},
	};
}
