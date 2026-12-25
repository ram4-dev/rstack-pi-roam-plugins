// The readers: who reads what, what they are asked, and what becomes of a draft. Every rule is decided here, at each
// call, from what is kept: never in the page, and never from what a reader or a captain says of itself.

import { randomUUID } from "node:crypto";
import { type PersonId, type SessionId, uuidv7 } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { Source } from "./contract.server.ts";
import type { Draft, Look, Reader, Reading, Said, Scope, Trouble, Turn } from "./contract.ts";
import { nextDaily } from "./daily.ts";
import { NoAnswer } from "./model.ts";
import { type Asks, answer, orStop, SPENT, tokensOf } from "./reader.ts";
import { earlier, onlyStart, plainName, together } from "./reading.ts";
import { type KeptAccess, type KeptDraft, type KeptTurn, sound } from "./store.ts";
import { Refused, world } from "./world.ts";

export type Keep = {
	readonly all: () => Promise<{
		readonly accesses: readonly KeptAccess[];
		readonly drafts: readonly KeptDraft[];
		readonly turns: readonly KeptTurn[];
	}>;
	readonly putAccess: (row: KeptAccess) => Promise<void>;
	/** Alone, whatever else of it can't be kept. */
	readonly cut: (id: string) => Promise<void>;
	readonly putDraft: (row: KeptDraft) => Promise<void>;
	readonly dropDraft: (id: string) => Promise<void>;
	readonly putTurn: (access: string, turn: Turn, gone: readonly string[]) => Promise<void>;
	readonly drop: (id: string) => Promise<void>;
};
type Which = { readonly source: string; readonly scope: string };
export type Made = Pick<
	KeptAccess,
	"owner" | "place" | "captain" | "captainSession" | "captainName" | "scopes" | "once"
> & { readonly days: number; readonly model: ModelChoice; readonly daily: { time: string; zone: string } | null };

/** A message is cut there: a reader needs what it says, not all of what it quotes. */
const MESSAGE_CHARS = 8_000;
/** All of one reading together: more than that no model takes well, nor an old computer. */
const READING_CHARS = 120_000;
const NAME_CHARS = 200;
const DAY = 86_400_000;
const KEPT_TURNS = 60;
const SHOWN_TURNS = 20;
/** Questions that wait for one reader. */
const MOST_WAITING = 5;
/** Readers of one person at work at once: on what they asked, and on what a captain or an hour did. Neither holds the other, nor another person's. */
const AT_ONCE = { person: 2, alone: 1 } as const;
type Lane = keyof typeof AT_ONCE;
/** One question, whatever it takes; and one look at a source in it. */
const ANSWER_MS = 8 * 60_000;
const READ_MS = 60_000;
/** All that one question sends to the model and gets from it, in all its requests together, in tokens. */
const QUESTION_TOKENS = 200_000;
/** Questions nobody typed, a day for each reader: a captain that goes round and round costs no more than this. */
const MOST_ALONE = 24;
/** And no more than this in tokens. */
const ALONE_TOKENS = 1_000_000;
/** Answers at its hour that nobody looked at, before it stops asking by itself. */
const MOST_UNSEEN = 7;
const same = (a: Which, b: Which) => a.source === b.source && a.scope === b.scope;
/** What a stranger wrote, as long as it wants, in a name: cut, and never in the middle of a letter. */
const short = (text: string): string =>
	text.length <= NAME_CHARS ? text : `${[...text.slice(0, NAME_CHARS)].slice(0, -1).join("")}…`;

type Work = { readonly stop: AbortController; waiting: number };

export class Desk {
	readonly #keep: Keep;
	readonly #sources: () => ReadonlyMap<string, Source>;
	readonly #changed: () => void;
	readonly #request: (row: KeptAccess, ...asked: Parameters<Asks>) => ReturnType<Asks>;
	readonly #now: () => number;
	readonly #accesses = new Map<string, KeptAccess>();
	readonly #newest = new Map<string, Map<string, { key: string; at: number }>>();
	readonly #drafts = new Map<string, KeptDraft>();
	readonly #turns = new Map<string, Turn[]>();
	/** The drafts on their way out: one touched twice goes once. */
	readonly #going = new Set<string>();
	/** Cut by their person, and not kept so yet: `false`, it is on its way; `true`, it failed. */
	readonly #cutting = new Map<string, boolean>();
	readonly #cuts = new Map<string, Promise<boolean>>();
	/** Who is at work, or waits to be. */
	readonly #work = new Map<string, Work>();
	readonly #lines = new Map<string, Promise<void>>();
	/** By person and lane: how many run, and who waits for one of them to end. */
	readonly #lanes = new Map<string, { running: number; readonly waiting: (() => void)[] }>();
	#closed = false;

	constructor(parts: {
		keep: Keep;
		sources: () => ReadonlyMap<string, Source>;
		changed: () => void;
		/** One request to the reader's model; rejects with why there is no answer (`NoAnswer`). */
		ask: (row: KeptAccess, ...asked: Parameters<Asks>) => ReturnType<Asks>;
		now?: () => number;
	}) {
		this.#keep = parts.keep;
		this.#sources = parts.sources;
		this.#changed = parts.changed;
		this.#request = parts.ask;
		this.#now = parts.now ?? Date.now;
	}
	async start(): Promise<void> {
		const { accesses, drafts, turns } = await this.#keep.all();
		for (const row of accesses) this.#accesses.set(row.id, sound(row));
		for (const row of drafts) if (this.#accesses.has(row.access)) this.#drafts.set(row.id, row);
		for (const { access, turn } of turns) this.#said(access).push(turn);
		// Cut off in the middle: said so, and never run again by itself.
		for (const [access, said] of this.#turns)
			if (this.#accesses.has(access) && said.at(-1)?.who !== "reader")
				await this.#tell(access, { who: "reader", text: "", trouble: "interrupted" });
		this.#changed();
	}
	/** Nobody goes on after this. */
	close(): void {
		this.#closed = true;
		for (const { stop } of this.#work.values()) stop.abort();
	}

	// A person's.

	view(owner: PersonId): { readers: Reader[]; drafts: Draft[] } {
		return {
			readers: [...this.#accesses.values()]
				.filter((row) => row.owner === owner && row.scopes.length > 0)
				.sort((a, b) => Number(this.#open(b)) - Number(this.#open(a)) || b.since - a.since)
				.map((row) => ({
					...{ id: row.id, captain: row.captainName, scopes: row.scopes, once: row.once, until: row.until },
					...{ read: row.read, daily: row.daily, unseen: row.unseen, busy: this.#work.has(row.id) },
					ended: this.#over(row),
					uncut: this.#cutting.get(row.id) === true,
					full: this.#full(row) ? (this.#today() + 1) * DAY : 0,
					model: modelOf(row),
					turns: this.#said(row.id).slice(-SHOWN_TURNS),
				})),
			drafts: [...this.#drafts.values()]
				.filter((row) => row.owner === owner)
				.sort((a, b) => b.at - a.at)
				.map((row) => this.#shown(row)),
		};
	}
	/** The message each of them was written for, where it is known. */
	answers(owner: PersonId): { draft: string; message: string }[] {
		return [...this.#drafts.values()].flatMap(({ id, owner: of, answers }) =>
			of === owner && answers !== undefined ? [{ draft: id, message: answers }] : [],
		);
	}
	#shown({ id, access, kind, text, revision, at, scope, owner, reading }: KeptDraft): Draft {
		const { captainName } = this.#accesses.get(access)!;
		return {
			...{ id, access, by: "", kind, captain: captainName, text, revision, at },
			...(scope === undefined ? {} : { scope }),
			...(reading === undefined ? {} : { reading }),
			...this.#leads({ access, scope, owner }),
		};
	}
	/** Where a draft would go now: asked of its source each time, never kept with it. */
	#leads({ access, scope, owner }: Pick<KeptDraft, "access" | "scope" | "owner">): { sends: boolean; to: string } {
		if (scope === undefined) return { sends: true, to: this.#accesses.get(access)!.captainName };
		const sending = this.#sources().get(scope.source)?.send;
		return { sends: sending !== undefined, to: sending?.to(owner, scope.scope) ?? "" };
	}
	async scopes(owner: PersonId): Promise<Scope[]> {
		const all = await Promise.all(
			[...this.#sources().values()].map(async (source) =>
				(await source.scopes(owner)).map(({ scope, name, account }) => ({
					...{ source: source.id, scope, name: short(name), account: short(account) },
				})),
			),
		);
		return all.flat();
	}
	/** What they are called, and that they are that person's: asked of each source, not of the page. */
	async described(owner: PersonId, which: readonly Which[]): Promise<Scope[]> {
		return Promise.all(
			which.map(async ({ source, scope }) => {
				const found = await this.#sources().get(source)?.describe(owner, scope);
				if (found === undefined) throw new Refused("That conversation isn't there any more.");
				return { source, scope, name: short(found.name), account: short(found.account) };
			}),
		);
	}
	/** A reader, kept whole before it is asked anything. */
	async make({ days, model, daily, ...row }: Made, ask: string): Promise<string> {
		const since = this.#now();
		const id = randomUUID();
		// What a captain may be told of it: a folder's name is the person's own; a conversation's, a stranger's.
		const own = await this.scopes(row.owner);
		const name = row.scopes
			.map((each) => (own.some((one) => same(one, each)) ? `${each.account}: ${each.name}` : "one conversation"))
			.join("\n");
		await this.#put({
			...row,
			...{
				id,
				since,
				until: days === 0 ? 0 : since + days * DAY,
				read: 0,
				cut: false,
				unseen: 0,
				day: 0,
				alone: 0,
				tokens: 0,
			},
			...{ session: "" as SessionId, name, retired: true },
			...{ provider: model.provider, model: model.model, thinking: model.thinking },
			...{ daily: daily?.time ?? "", zone: daily?.zone ?? "", ask: daily === null ? "" : ask },
			next: daily === null ? 0 : nextDaily(daily.time, daily.zone, since),
		});
		await this.#ask(id, "person", ask);
		return id;
	}
	async say(owner: PersonId, id: string, text: string): Promise<void> {
		this.#own(owner, id);
		await this.#ask(id, "person", text);
	}
	async choose(owner: PersonId, id: string, { provider, model, thinking }: ModelChoice, place: string): Promise<void> {
		await this.#put({ ...this.#own(owner, id), provider, model, thinking, place });
	}
	stop(owner: PersonId, id: string): void {
		this.#own(owner, id);
		this.#work.get(id)?.stop.abort();
	}
	async seen(owner: PersonId, id: string): Promise<void> {
		const row = this.#accesses.get(id);
		if (row?.owner === owner && row.unseen > 0) await this.#put({ ...row, unseen: 0 });
	}
	/** `false`: it couldn't be kept. It reads nothing meanwhile, but isn't cut: Pi would open it again as it restarts. */
	async cut(owner: PersonId, id: string): Promise<boolean> {
		const before = this.#accesses.get(id);
		if (before === undefined || before.owner !== owner || before.cut) return true;
		// Touched twice, it is one cut, and both hear how it ended.
		const cut = this.#cuts.get(id) ?? this.#cut(id).finally(() => this.#cuts.delete(id));
		this.#cuts.set(id, cut);
		return cut;
	}
	async #cut(id: string): Promise<boolean> {
		// Here at once: a slow disk gives it no last look.
		if (!this.#cutting.has(id)) this.#cutting.set(id, false);
		this.#work.get(id)?.stop.abort();
		try {
			await this.#keep.cut(id);
		} catch (error) {
			world().heard?.(error);
			// It may have been kept, and only the word of it lost.
			if (!(await this.#wasCut(id))) {
				this.#cutting.set(id, true);
				this.#changed();
				return false;
			}
		}
		const row = this.#accesses.get(id);
		if (row !== undefined) {
			const now = { ...row, cut: true, next: 0 };
			this.#accesses.set(id, now);
			// It is cut already, whether this is kept or not.
			await this.#put(now).catch((error: unknown) => world().heard?.(error));
		}
		this.#cutting.delete(id);
		this.#changed();
		return true;
	}
	/** As it is kept, and not as it is thought to be. */
	async #wasCut(id: string): Promise<boolean> {
		if (this.#accesses.get(id)?.cut !== false) return true;
		const kept = await this.#keep.all().catch(() => undefined);
		return this.#accesses.get(id)?.cut !== false || kept?.accesses.find((row) => row.id === id)?.cut === true;
	}
	/** Cut, and nothing of it is left. */
	async remove(owner: PersonId, id: string): Promise<boolean> {
		if (this.#accesses.get(id)?.owner !== owner) return true;
		if (!(await this.cut(owner, id))) return false;
		await this.#lines.get(id);
		const row = this.#accesses.get(id);
		if (row === undefined) return true;
		await this.#keep.drop(id);
		for (const draft of [...this.#drafts.values()]) if (draft.access === id) this.#drafts.delete(draft.id);
		this.#accesses.delete(id);
		this.#turns.delete(id);
		this.#newest.delete(id);
		// One of 0.1 whose session is still to be archived: only that stays, seen by nobody, until it is.
		if (row.session !== "" && !row.retired)
			await this.#put({ ...row, name: "", scopes: [], ask: "", captainName: "" });
		this.#changed();
		return true;
	}
	async discard(owner: PersonId, id: string): Promise<void> {
		if (this.#drafts.get(id)?.owner !== owner) return;
		this.#drafts.delete(id);
		await this.#keep.dropDraft(id);
		this.#changed();
	}
	/** Sends exactly what the person saw, and once: this draft, at this revision, to where the page said it goes. */
	async send(
		owner: PersonId,
		{ draft: id, revision, to, text }: { draft: string; revision: number; to: string; text: string },
		tell: (access: KeptAccess, text: string, once: string, reading: Reading | undefined) => Promise<void>,
	): Promise<"done" | "changed" | "gone"> {
		const draft = this.#drafts.get(id);
		if (draft === undefined || draft.owner !== owner || this.#going.has(id)) return "gone";
		// Written again since, or it would go to someone else now: the person looks once more.
		if (draft.revision !== revision || this.#leads(draft).to !== to) {
			// The page may not know yet: it asks again.
			this.#changed();
			return "changed";
		}
		this.#going.add(id);
		try {
			const once = `${id}:${revision}`;
			if (draft.scope === undefined) await tell(this.#accesses.get(draft.access)!, text, once, draft.reading);
			else {
				const sending = this.#sources().get(draft.scope.source)?.send;
				if (sending === undefined) throw new Refused("This can't be sent from here.");
				await sending.run(owner, draft.scope.scope, text, once);
			}
			await this.discard(owner, id);
			return "done";
		} finally {
			this.#going.delete(id);
		}
	}

	// A captain's: `session` is who the server says is calling.

	/** Its readers, by names that say nothing of what a stranger wrote: a mail's subject is one. */
	leads(session: SessionId): { reader: string; name: string; scopes: string[] }[] {
		return [...this.#accesses.values()]
			.filter((each) => each.captainSession === session && this.#open(each))
			.sort((a, b) => a.since - b.since)
			.map(({ id, session: old, name: called }, at) => ({
				...{ reader: id, name: `Reader ${at + 1}` },
				// One of 0.1 was called by what it read.
				scopes: old === "" ? called.split("\n") : ["messages"],
			}));
	}
	async asked(session: SessionId, id: string, question: string): Promise<void> {
		const row = this.#accesses.get(id);
		if (row === undefined || row.captainSession !== session || !this.#open(row))
			throw new Refused("No reader of yours by that id reads now: list them again.");
		await this.#ask(id, "captain", question);
	}

	// The clock's.

	/** When something is due by itself: an hour set, or an end. */
	nextDue(): number | undefined {
		const due = [...this.#accesses.values()]
			.filter((row) => this.#open(row))
			.flatMap(({ until, next }) => [until, next].filter((at) => at !== 0));
		return due.length === 0 ? undefined : Math.min(...due);
	}
	/** Asks those whose hour came. One that came while Pi was off is asked once, however many days it was. */
	async due(): Promise<void> {
		const now = this.#now();
		for (const id of [...this.#accesses.keys()]) {
			// As it is now, and changed before anything is waited for: called twice, it asks once.
			const row = this.#accesses.get(id);
			if (row !== undefined && this.#open(row) && row.next !== 0 && row.next <= now) {
				// Nobody looks: it costs, and is of no use. Its person asks again when they want.
				if (row.unseen >= MOST_UNSEEN) {
					await this.#put({ ...row, daily: "", next: 0 });
					await this.#tell(id, { who: "reader", text: "", trouble: "paused" });
					continue;
				}
				// The next one first: cut off after this, it is missed and not repeated.
				await this.#put({ ...row, next: nextDaily(row.daily, row.zone, now) });
				await this.#ask(row.id, "schedule", row.ask).catch((error: unknown) => {
					if (!(error instanceof Refused)) throw error;
				});
			}
		}
	}

	// A reader at work.

	async #ask(id: string, who: Exclude<Turn["who"], "reader">, text: string): Promise<void> {
		if (this.#closed) throw new Refused("Pi is stopping.");
		const work = this.#work.get(id) ?? { stop: new AbortController(), waiting: 0 };
		if (work.waiting >= MOST_WAITING) throw new Refused("It has too many questions waiting.");
		if (who !== "person") {
			const row = this.#reading(id);
			if (this.#full(row))
				throw new Refused(
					"It was asked all it may for today, and takes no more until tomorrow. Its person may ask it.",
				);
			// Counted at once: asked many times together, no more get in.
			this.#count(id, 1, 0);
		}
		work.waiting += 1;
		this.#work.set(id, work);
		// Kept before anything is asked, in the order they came.
		const kept = this.#tell(id, { who, text });
		const before = this.#lines.get(id) ?? Promise.resolve();
		const line = before
			.then(() => this.#work_(id, kept, who === "person" ? "person" : "alone"))
			.catch((error: unknown) => world().heard?.(error));
		this.#lines.set(id, line);
		await kept;
	}
	async #work_(id: string, kept: Promise<Turn>, lane: Lane): Promise<void> {
		const work = this.#work.get(id)!;
		let leave: (() => void) | undefined;
		let said: Pick<Turn, "text" | "trouble" | "reading">;
		try {
			const question = await kept;
			leave = await this.#room(this.#reading(id).owner, lane, work.stop.signal);
			said = await this.#answer(id, question, work.stop.signal, lane);
		} catch (error) {
			world().heard?.(error);
			said = { text: "", trouble: work.stop.signal.aborted ? "stopped" : troubleOf(error) };
		} finally {
			leave?.();
		}
		work.waiting -= 1;
		if (work.waiting === 0) this.#work.delete(id);
		// Stopped: what comes after it is another matter.
		else if (work.stop.signal.aborted) this.#work.set(id, { stop: new AbortController(), waiting: work.waiting });
		this.#changed();
		// Stopping: the next start says it was cut off.
		if (this.#closed || !this.#accesses.has(id)) return;
		await this.#tell(id, { who: "reader", ...said });
		const row = this.#accesses.get(id)!;
		await this.#put({ ...row, unseen: row.unseen + 1 });
	}
	async #answer(id: string, question: Turn, stop: AbortSignal, lane: Lane): Promise<Pick<Turn, "text" | "reading">> {
		stop.throwIfAborted();
		const signal = AbortSignal.any([stop, AbortSignal.timeout(ANSWER_MS)]);
		const row = this.#reading(id);
		await orStop(this.#reachable(row), signal);
		const said = this.#said(id);
		const asked = said.indexOf(question);
		const past = earlier(said.slice(0, asked).findLast(({ who, text }) => who === "reader" && text !== "")?.reading);
		const folders = await orStop(this.#folders(row), signal);
		let now: Look[] = [];
		/** As it was when the model was last asked: what it writes comes from that, not from what it asks for beside it. */
		let reading: Reading = { now, ...past };
		/** The newest message it got of each place, now and as of then: what an answer it writes is to. */
		const newest = this.#newest.get(id) ?? new Map<string, { key: string; at: number }>();
		this.#newest.set(id, newest);
		let known = new Map(newest);
		const looked = (
			asked: Which & { unread: boolean },
			got: Pick<Look, "got" | "of" | "start" | "cut" | "failed">,
		) => {
			const { source, scope, unread } = asked;
			const folder = folders.get(JSON.stringify([source, scope]));
			const its = row.scopes.find((each) => same(each, asked))!;
			now = together([
				...now,
				{
					...{ source, scope, unread, once: row.once, service: this.#sources().get(source)?.name ?? source },
					...{ place: folder ?? "", account: plainName(its.account), ...got },
				},
			]);
		};
		let left = QUESTION_TOKENS;
		const today = () => (lane === "person" ? left : ALONE_TOKENS - this.#spent(this.#reading(id)).tokens);
		try {
			const text = await answer(
				{
					turns: said.slice(0, asked + 1),
					ask: (...asked) => {
						reading = { now, ...past };
						known = new Map(newest);
						return this.#request(this.#reading(id), ...asked);
					},
					now: this.#now(),
					spend: {
						left: () => Math.min(left, today()),
						add: (tokens) => {
							left -= tokens;
							if (lane === "alone") this.#count(id, 0, tokens);
						},
					},
					hands: {
						list: () => [...this.#reading(id).scopes],
						read: async (asked, room) => {
							// Not let in: there is nothing of its own it missed.
							this.#let(id, asked);
							try {
								if (room <= 0) throw new Refused(SPENT);
								const { cut, start, last, ...got } = await orStop(
									this.read(id, asked, room),
									AbortSignal.timeout(READ_MS),
								);
								const all = got.messages.length;
								looked(asked, { got: all - start, of: all + got.left, start, cut, failed: false });
								const place = JSON.stringify([asked.source, asked.scope]);
								if (last !== undefined && last.at >= (newest.get(place)?.at ?? 0)) newest.set(place, last);
								return got;
							} catch (error) {
								looked(asked, { got: 0, of: 0, start: 0, cut: 0, failed: true });
								if (error instanceof DOMException) throw new Refused("Its messages can't be reached now.");
								throw error;
							}
						},
						draft: (which, text) =>
							this.propose(
								id,
								which,
								text,
								reading,
								known.get(JSON.stringify([which.source, which.scope]))?.key,
							),
						note: row.captain === "" ? undefined : (text) => this.note(id, text, reading),
					},
				},
				signal,
			);
			return { text, reading };
		} catch (error) {
			// The day's ran out before the question's: from here on it says so.
			if (error instanceof NoAnswer && error.trouble === "costly" && today() < left) {
				this.#count(id, 0, Math.max(0, today()));
				throw new NoAnswer("today");
			}
			throw error;
		}
	}
	/** What the folders it may read are called now. A conversation isn't one: its name is what a stranger wrote. */
	async #folders(row: KeptAccess): Promise<Map<string, string>> {
		const names = new Map<string, string>();
		for (const source of new Set(row.scopes.map((each) => each.source)))
			for (const { scope, name } of (await this.#sources()
				.get(source)
				?.scopes(row.owner)
				.catch(() => [])) ?? [])
				names.set(JSON.stringify([source, scope]), plainName(name));
		return names;
	}
	/** What nobody typed took of it today. */
	#spent({ day, alone, tokens }: KeptAccess): { alone: number; tokens: number } {
		return day === this.#today() ? { alone, tokens } : { alone: 0, tokens: 0 };
	}
	#full(row: KeptAccess): boolean {
		const { alone, tokens } = this.#spent(row);
		return alone >= MOST_ALONE || tokens >= ALONE_TOKENS;
	}
	#today(): number {
		return Math.floor(this.#now() / DAY);
	}
	#count(id: string, asked: number, sent: number): void {
		const row = this.#accesses.get(id);
		if (row === undefined) return;
		const { alone, tokens } = this.#spent(row);
		const now = { ...row, day: this.#today(), alone: alone + asked, tokens: tokens + sent };
		void this.#put(now).catch((error: unknown) => world().heard?.(error));
	}
	/** That there is something to read, before a model is asked anything. */
	async #reachable(row: KeptAccess): Promise<void> {
		let away = false;
		for (const { source, scope } of row.scopes) {
			const from = this.#sources().get(source);
			// Its plugin is off, or still starting.
			const found = from === undefined ? null : await from.describe(row.owner, scope).catch(() => null);
			if (found !== null && found !== undefined) return;
			away ||= found === null;
		}
		throw new NoAnswer(away ? "away" : "gone");
	}
	/** A place to work in, once there is one; stopped meanwhile, it is left at once. Answers what gives it back. */
	async #room(owner: PersonId, lane: Lane, stop: AbortSignal): Promise<() => void> {
		const key = `${lane} ${owner}`;
		const its = this.#lanes.get(key) ?? { running: 0, waiting: [] };
		this.#lanes.set(key, its);
		if (its.running >= AT_ONCE[lane]) {
			const { promise, resolve } = Promise.withResolvers<void>();
			its.waiting.push(resolve);
			try {
				// Whoever leaves hands its place over: it is never free in between.
				await orStop(promise, stop);
			} catch (error) {
				const at = its.waiting.indexOf(resolve);
				if (at >= 0) its.waiting.splice(at, 1);
				// Handed over in the same moment it was stopped: on to the next.
				else this.#leave(its);
				throw error;
			}
		} else {
			stop.throwIfAborted();
			its.running += 1;
		}
		return () => this.#leave(its);
	}
	#leave(its: { running: number; readonly waiting: (() => void)[] }): void {
		const next = its.waiting.shift();
		if (next === undefined) its.running -= 1;
		else next();
	}
	async read(
		id: string,
		{ source, scope, unread, limit }: Which & { unread: boolean; limit: number },
		/** In tokens. */
		most = Number.POSITIVE_INFINITY,
		/** `left`: how many aren't here; `cut`: how many are without their end; `start`: of how many only that came. */
	): Promise<{
		messages: Said[];
		left: number;
		cut: number;
		start: number;
		/** The newest that came whole, by its source's name for it: the desk's, never the model's. */
		last: { key: string; at: number } | undefined;
	}> {
		const row = this.#let(id, { source, scope });
		const from = this.#sources().get(source);
		if (from === undefined) throw new Refused("Its messages can't be reached now.");
		const { messages, left } = await from.read(row.owner, scope, {
			...{ unread, limit },
			...(row.once ? { before: row.since } : {}),
		});
		// Cut while it was being fetched: it isn't handed over.
		const now = this.#let(id, { source, scope });
		await this.#put({ ...now, read: this.#now() });
		const kept: Said[] = [];
		let room = READING_CHARS;
		let tokens = most;
		for (const each of messages.toReversed()) {
			const text = each.text.length <= MESSAGE_CHARS ? each.text : `${each.text.slice(0, MESSAGE_CHARS)}\n[…]`;
			room -= text.length;
			tokens -= tokensOf(text);
			if ((room < 0 || tokens < 0) && kept.length > 0) break;
			kept.unshift({ who: each.who, at: each.at, unread: each.unread, text });
		}
		const given = messages.slice(messages.length - kept.length);
		const start = given.filter(({ text }) => onlyStart(text)).length;
		const cut = given.filter(({ text }) => text.length > MESSAGE_CHARS && !onlyStart(text)).length;
		const whole = given.findLast(({ text }) => !onlyStart(text));
		const last = whole?.key ? { key: whole.key, at: whole.at } : undefined;
		// A source's count is its own: one that is none is none.
		const more = Number.isSafeInteger(left) && left > 0 ? left : 0;
		return { messages: kept, left: more + messages.length - kept.length, cut, start, last };
	}
	async propose(
		id: string,
		which: Which,
		text: string,
		reading?: Reading,
		/** The message it is to. */
		answers?: string,
	): Promise<{ draft: string; revision: number }> {
		const row = this.#let(id, which);
		return this.#write(row, "answer", text, row.scopes.find((each) => same(each, which))!, reading, answers);
	}
	async note(id: string, text: string, reading?: Reading): Promise<{ draft: string; revision: number }> {
		const row = this.#reading(id);
		if (row.captain === "") throw new Refused("You read for no collie: say it in your answer.");
		return this.#write(row, "note", text, undefined, reading);
	}
	/** One waits for each reader and place: written again, it takes the other's place with a higher revision. */
	async #write(
		row: KeptAccess,
		kind: KeptDraft["kind"],
		text: string,
		scope?: Scope,
		reading?: Reading,
		answers?: string,
	) {
		const before = [...this.#drafts.values()].find(
			(each) =>
				each.access === row.id &&
				each.kind === kind &&
				(scope === undefined || (each.scope !== undefined && same(each.scope, scope))) &&
				!this.#going.has(each.id),
		);
		const draft: KeptDraft = {
			...{ id: before?.id ?? randomUUID(), access: row.id, owner: row.owner, kind, text },
			...{ revision: (before?.revision ?? 0) + 1, at: this.#now() },
			...(scope === undefined ? {} : { scope }),
			...(reading === undefined ? {} : { reading }),
			...(answers === undefined ? {} : { answers }),
		};
		this.#drafts.set(draft.id, draft);
		await this.#keep.putDraft(draft);
		this.#changed();
		return { draft: draft.id, revision: draft.revision };
	}

	// Readers of 0.1 (`legacy.ts`).

	/** Those whose session is still to be put away. */
	unretired(): KeptAccess[] {
		return [...this.#accesses.values()].filter(({ session, retired }) => session !== "" && !retired);
	}
	async retired(id: string): Promise<void> {
		const row = this.#accesses.get(id);
		if (row === undefined) return;
		if (row.scopes.length > 0) return this.#put({ ...row, retired: true });
		// Deleted meanwhile.
		this.#accesses.delete(id);
		await this.#keep.drop(id);
	}

	#said(id: string): Turn[] {
		let said = this.#turns.get(id);
		if (said === undefined) {
			said = [];
			this.#turns.set(id, said);
		}
		return said;
	}
	async #tell(
		id: string,
		{ who, text, trouble, reading }: Pick<Turn, "who" | "text" | "trouble" | "reading">,
	): Promise<Turn> {
		const turn: Turn = {
			...{ id: uuidv7(), who, text, at: this.#now() },
			...(trouble === undefined ? {} : { trouble }),
			...(reading === undefined ? {} : { reading }),
		};
		const said = this.#said(id);
		said.push(turn);
		const gone = said.splice(0, Math.max(0, said.length - KEPT_TURNS)).map((each) => each.id);
		this.#changed();
		await this.#keep.putTurn(id, turn, gone);
		return turn;
	}
	#over({ cut, until }: KeptAccess): boolean {
		return cut || (until !== 0 && until <= this.#now());
	}
	#open(row: KeptAccess): boolean {
		return !this.#over(row) && !this.#cutting.has(row.id);
	}
	#own(owner: PersonId, id: string): KeptAccess {
		const row = this.#accesses.get(id);
		// The same words for another person's as for none.
		if (row === undefined || row.owner !== owner || !this.#open(row)) throw new Refused("It doesn't read any more.");
		return row;
	}
	#reading(id: string): KeptAccess {
		const row = this.#accesses.get(id);
		if (row === undefined || !this.#open(row)) throw new Refused("Nobody lets you read that now.");
		return row;
	}
	#let(id: string, which: Which): KeptAccess {
		const row = this.#reading(id);
		if (!row.scopes.some((each) => same(each, which))) throw new Refused("Nobody lets you read that now.");
		return row;
	}
	async #put(given: KeptAccess): Promise<void> {
		const row = sound(given);
		this.#accesses.set(row.id, row);
		await this.#keep.putAccess(row);
		this.#changed();
	}
}

const modelOf = ({ provider, model, thinking }: KeptAccess): ModelChoice | null =>
	provider === "" ? null : ({ provider, model, thinking } as unknown as ModelChoice);
export const troubleOf = (error: unknown): Trouble =>
	error instanceof NoAnswer
		? error.trouble
		: error instanceof Refused
			? "gone"
			: error instanceof DOMException && error.name === "TimeoutError"
				? "long"
				: "model";
