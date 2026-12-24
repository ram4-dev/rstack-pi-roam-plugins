// The readers: who reads what, what they are asked, and what becomes of a draft. Every rule is decided here, at each
// call, from what is kept: never in the page, and never from what a reader or a captain says of itself.

import { randomUUID } from "node:crypto";
import { type PersonId, type SessionId, uuidv7 } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { Source } from "./contract.server.ts";
import type { Draft, Reader, Said, Scope, Trouble, Turn } from "./contract.ts";
import { nextDaily } from "./daily.ts";
import { NoAnswer } from "./model.ts";
import { type Asks, answer } from "./reader.ts";
import type { KeptAccess, KeptDraft, KeptTurn } from "./store.ts";
import { Refused, world } from "./world.ts";

export type Keep = {
	readonly all: () => Promise<{
		readonly accesses: readonly KeptAccess[];
		readonly drafts: readonly KeptDraft[];
		readonly turns: readonly KeptTurn[];
	}>;
	readonly putAccess: (row: KeptAccess) => Promise<void>;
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
/** Questions that wait for one reader, and readers at work at once in all of Pi. */
const MOST_WAITING = 5;
const AT_ONCE = 2;
/** One question, whatever it takes. */
const ANSWER_MS = 8 * 60_000;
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
	readonly #drafts = new Map<string, KeptDraft>();
	readonly #turns = new Map<string, Turn[]>();
	/** The drafts on their way out: one touched twice goes once. */
	readonly #going = new Set<string>();
	/** Who is at work, or waits to be. */
	readonly #work = new Map<string, Work>();
	readonly #lines = new Map<string, Promise<void>>();
	#running = 0;
	readonly #turnsToRun: (() => void)[] = [];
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
		for (const row of accesses) this.#accesses.set(row.id, row);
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
				.filter((row) => row.owner === owner && this.#open(row))
				.sort((a, b) => b.since - a.since)
				.map((row) => ({
					...{ id: row.id, captain: row.captainName, scopes: row.scopes, once: row.once, until: row.until },
					...{ read: row.read, daily: row.daily, unseen: row.unseen, busy: this.#work.has(row.id) },
					model: modelOf(row),
					turns: this.#said(row.id).slice(-SHOWN_TURNS),
				})),
			drafts: [...this.#drafts.values()]
				.filter((row) => row.owner === owner)
				.sort((a, b) => b.at - a.at)
				.map((row) => this.#shown(row)),
		};
	}
	#shown({ id, access, kind, text, revision, at, scope, owner }: KeptDraft): Draft {
		const { captainName } = this.#accesses.get(access)!;
		return {
			...{ id, access, by: "", kind, captain: captainName, text, revision, at },
			...(scope === undefined ? {} : { scope }),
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
			...{ id, since, until: days === 0 ? 0 : since + days * DAY, read: 0, cut: false, unseen: 0 },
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
	async cut(owner: PersonId, id: string): Promise<void> {
		const row = this.#accesses.get(id);
		if (row === undefined || row.owner !== owner) return;
		// Here at once: a slow disk gives it no last look.
		const now = { ...row, cut: true, next: 0 };
		this.#accesses.set(id, now);
		this.#work.get(id)?.stop.abort();
		await this.#put(now);
	}
	/** Cut, and nothing of it is left. */
	async remove(owner: PersonId, id: string): Promise<void> {
		if (this.#accesses.get(id)?.owner !== owner) return;
		await this.cut(owner, id);
		await this.#lines.get(id);
		for (const draft of [...this.#drafts.values()]) if (draft.access === id) this.#drafts.delete(draft.id);
		this.#accesses.delete(id);
		this.#turns.delete(id);
		await this.#keep.drop(id);
		this.#changed();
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
		tell: (access: KeptAccess, text: string, once: string) => Promise<void>,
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
			if (draft.scope === undefined) await tell(this.#accesses.get(draft.access)!, text, once);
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
		work.waiting += 1;
		this.#work.set(id, work);
		// Kept before anything is asked, in the order they came.
		const kept = this.#tell(id, { who, text });
		const before = this.#lines.get(id) ?? Promise.resolve();
		const line = before.then(() => this.#work_(id, kept)).catch((error: unknown) => world().heard?.(error));
		this.#lines.set(id, line);
		await kept;
	}
	async #work_(id: string, kept: Promise<Turn>): Promise<void> {
		const work = this.#work.get(id)!;
		await this.#room();
		let said: Pick<Turn, "text" | "trouble">;
		try {
			const question = await kept;
			said = { text: await this.#answer(id, question, work.stop.signal) };
		} catch (error) {
			world().heard?.(error);
			said = { text: "", trouble: work.stop.signal.aborted ? "stopped" : troubleOf(error) };
		} finally {
			this.#running -= 1;
			this.#turnsToRun.shift()?.();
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
	async #answer(id: string, question: Turn, stop: AbortSignal): Promise<string> {
		stop.throwIfAborted();
		const signal = AbortSignal.any([stop, AbortSignal.timeout(ANSWER_MS)]);
		const row = this.#reading(id);
		const said = this.#said(id);
		return answer(
			{
				turns: said.slice(0, said.indexOf(question) + 1),
				ask: (...asked) => this.#request(this.#reading(id), ...asked),
				now: this.#now(),
				hands: {
					list: () => [...this.#reading(id).scopes],
					read: (asked) => this.read(id, asked),
					draft: (which, text) => this.propose(id, which, text),
					note: row.captain === "" ? undefined : (text) => this.note(id, text),
				},
			},
			signal,
		);
	}
	async #room(): Promise<void> {
		if (this.#running >= AT_ONCE) await new Promise<void>((resolve) => this.#turnsToRun.push(resolve));
		this.#running += 1;
	}
	async read(
		id: string,
		{ source, scope, unread, limit }: Which & { unread: boolean; limit: number },
	): Promise<{ messages: Said[]; left: number }> {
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
		for (const each of messages.toReversed()) {
			const text = each.text.length <= MESSAGE_CHARS ? each.text : `${each.text.slice(0, MESSAGE_CHARS)}\n[…]`;
			room -= text.length;
			if (room < 0 && kept.length > 0) break;
			kept.unshift({ ...each, text });
		}
		return { messages: kept, left: left + messages.length - kept.length };
	}
	async propose(id: string, which: Which, text: string): Promise<{ draft: string; revision: number }> {
		const row = this.#let(id, which);
		return this.#write(row, "answer", text, row.scopes.find((each) => same(each, which))!);
	}
	async note(id: string, text: string): Promise<{ draft: string; revision: number }> {
		const row = this.#reading(id);
		if (row.captain === "") throw new Refused("You read for no captain: say it in your answer.");
		return this.#write(row, "note", text);
	}
	/** One waits for each reader and place: written again, it takes the other's place with a higher revision. */
	async #write(row: KeptAccess, kind: KeptDraft["kind"], text: string, scope?: Scope) {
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
		if (row !== undefined) await this.#put({ ...row, retired: true });
	}

	#said(id: string): Turn[] {
		let said = this.#turns.get(id);
		if (said === undefined) {
			said = [];
			this.#turns.set(id, said);
		}
		return said;
	}
	async #tell(id: string, { who, text, trouble }: Pick<Turn, "who" | "text" | "trouble">): Promise<Turn> {
		const turn: Turn = {
			...{ id: uuidv7(), who, text, at: this.#now() },
			...(trouble === undefined ? {} : { trouble }),
		};
		const said = this.#said(id);
		said.push(turn);
		const gone = said.splice(0, Math.max(0, said.length - KEPT_TURNS)).map((each) => each.id);
		this.#changed();
		await this.#keep.putTurn(id, turn, gone);
		return turn;
	}
	#open({ cut, until }: KeptAccess): boolean {
		return !cut && (until === 0 || until > this.#now());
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
	async #put(row: KeptAccess): Promise<void> {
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
