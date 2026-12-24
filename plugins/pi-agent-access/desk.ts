// Who may read what, and what becomes of a draft. Every rule is decided here, at each call, from what is kept: never in
// the page, and never from what an agent says of itself.

import { randomUUID } from "node:crypto";
import type { PersonId, SessionId } from "@earendil-works/pi-roam/v1";
import type { Source } from "./contract.server.ts";
import type { Access, Draft, Said, Scope } from "./contract.ts";
import type { KeptAccess, KeptDraft } from "./store.ts";

/** Said to the agent or the person, in words. */
export class Refused extends Error {}

export type Keep = {
	readonly all: () => Promise<{ readonly accesses: readonly KeptAccess[]; readonly drafts: readonly KeptDraft[] }>;
	readonly putAccess: (row: KeptAccess) => Promise<void>;
	readonly putDraft: (row: KeptDraft) => Promise<void>;
	readonly dropDraft: (id: string) => Promise<void>;
	readonly drop: (id: string) => Promise<void>;
};
type Which = { readonly source: string; readonly scope: string };

/** A message is cut there: a reader needs what it says, not all of what it quotes. */
const MESSAGE_CHARS = 8_000;
const DAY = 86_400_000;
const same = (a: Which, b: Which) => a.source === b.source && a.scope === b.scope;

export class Desk {
	readonly #keep: Keep;
	readonly #sources: () => ReadonlyMap<string, Source>;
	readonly #changed: () => void;
	readonly #now: () => number;
	readonly #accesses = new Map<string, KeptAccess>();
	readonly #drafts = new Map<string, KeptDraft>();
	/** The drafts on their way out: one touched twice goes once. */
	readonly #going = new Set<string>();
	known = false;

	constructor(parts: {
		keep: Keep;
		sources: () => ReadonlyMap<string, Source>;
		changed: () => void;
		now?: () => number;
	}) {
		this.#keep = parts.keep;
		this.#sources = parts.sources;
		this.#changed = parts.changed;
		this.#now = parts.now ?? Date.now;
	}
	async start(): Promise<void> {
		const { accesses, drafts } = await this.#keep.all();
		for (const row of accesses) this.#accesses.set(row.id, row);
		for (const row of drafts) this.#drafts.set(row.id, row);
		this.known = true;
		this.#changed();
	}

	/** When the next one ends by itself. */
	nextEnd(): number | undefined {
		const ends = [...this.#accesses.values()].filter((row) => row.until !== 0 && this.#open(row));
		return ends.length === 0 ? undefined : Math.min(...ends.map(({ until }) => until));
	}

	// A person's.

	mine(owner: PersonId): { accesses: Access[]; drafts: Draft[] } {
		return {
			accesses: [...this.#accesses.values()]
				.filter((row) => row.owner === owner && this.#open(row))
				.sort((a, b) => b.since - a.since)
				.map(({ id, name, session, captainName: captain, scopes, once, until, read }) => ({
					...{ id, name, session, captain, scopes, once, until, read },
				})),
			drafts: [...this.#drafts.values()]
				.filter((row) => row.owner === owner)
				.sort((a, b) => b.at - a.at)
				.map((row) => this.#shown(row)),
		};
	}
	#shown({ id, access, kind, text, revision, at, scope, owner }: KeptDraft): Draft {
		const { name, captainName } = this.#accesses.get(access)!;
		return {
			...{ id, access, by: name, kind, captain: captainName, text, revision, at },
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
				(await source.scopes(owner)).map((each) => ({ source: source.id, ...each })),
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
				return { source, scope, name: found.name, account: found.account };
			}),
		);
	}
	/** Kept before the reader is told anything: from its first request on it is known as one. */
	async let(
		access: Pick<
			KeptAccess,
			"owner" | "session" | "name" | "captain" | "captainSession" | "captainName" | "scopes" | "once"
		> & {
			readonly days: number;
		},
	): Promise<void> {
		const { days, ...row } = access;
		const since = this.#now();
		const until = days === 0 ? 0 : since + days * DAY;
		await this.#put({ ...row, id: randomUUID(), since, until, read: 0, cut: false });
	}
	async cut(owner: PersonId, id: string): Promise<void> {
		const row = this.#accesses.get(id);
		if (row === undefined || row.owner !== owner) return;
		// Here at once: a slow disk gives it no last look.
		this.#accesses.set(id, { ...row, cut: true });
		await this.#put({ ...row, cut: true });
	}
	async discard(owner: PersonId, id: string): Promise<void> {
		if (this.#drafts.get(id)?.owner !== owner) return;
		this.#drafts.delete(id);
		await this.#keep.dropDraft(id);
		this.#changed();
	}
	/** Sends exactly what the person saw, and once: this draft, at this revision, where it was written for. */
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

	// An agent's: `session` is who the server says is calling.

	shared(session: SessionId) {
		const row = this.#reader(session);
		return {
			known: this.known,
			reader: row !== undefined,
			forCaptain: row !== undefined && row.captain !== "" && this.#open(row),
			open: row !== undefined && this.#open(row) ? row.scopes : [],
			leads: [...this.#accesses.values()]
				.filter((each) => each.captainSession === session && this.#open(each))
				.map(({ id, name, scopes }) => ({
					...{ reader: id, name, scopes: scopes.map((each) => `${each.account}: ${each.name}`) },
				})),
		};
	}
	async read(
		session: SessionId,
		{ source, scope, unread, limit }: Which & { unread: boolean; limit: number },
	): Promise<{ messages: Said[]; left: number }> {
		const row = this.#let(session, { source, scope });
		const from = this.#sources().get(source);
		if (from === undefined) throw new Refused("Its messages can't be reached now.");
		const { messages, left } = await from.read(row.owner, scope, {
			...{ unread, limit },
			...(row.once ? { before: row.since } : {}),
		});
		// Cut while it was being fetched: it isn't handed over.
		const now = this.#let(session, { source, scope });
		await this.#put({ ...now, read: this.#now() });
		return {
			messages: messages.map(({ text, ...each }) => ({
				...each,
				text: text.length <= MESSAGE_CHARS ? text : `${text.slice(0, MESSAGE_CHARS)}\n[…]`,
			})),
			left,
		};
	}
	async propose(session: SessionId, which: Which, text: string): Promise<{ draft: string; revision: number }> {
		const row = this.#let(session, which);
		const scope = row.scopes.find((each) => same(each, which))!;
		return this.#write(row, "answer", text, scope);
	}
	async note(session: SessionId, text: string): Promise<{ draft: string; revision: number }> {
		const row = this.#reader(session);
		if (row === undefined || row.captain === "" || !this.#open(row))
			throw new Refused("You read for no captain: answer in your chat.");
		return this.#write(row, "note", text);
	}
	/** One waits for each agent and place: written again, it takes the other's place with a higher revision. */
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
	/** The reader a captain may ask: its own, and only while it reads. */
	led(captain: SessionId, id: string): KeptAccess {
		const row = this.#accesses.get(id);
		if (row === undefined || row.captainSession !== captain || !this.#open(row))
			throw new Refused("No reader of yours by that id reads now: list them again.");
		return row;
	}
	/** Its session is gone for good, and with it what it read. */
	async forget(session: SessionId): Promise<void> {
		for (const row of [...this.#accesses.values()].filter((each) => each.session === session)) {
			for (const draft of [...this.#drafts.values()]) if (draft.access === row.id) this.#drafts.delete(draft.id);
			this.#accesses.delete(row.id);
			await this.#keep.drop(row.id);
		}
		this.#changed();
	}

	#open({ cut, until }: KeptAccess): boolean {
		return !cut && (until === 0 || until > this.#now());
	}
	#reader(session: SessionId): KeptAccess | undefined {
		return [...this.#accesses.values()].find((each) => each.session === session);
	}
	#let(session: SessionId, which: Which): KeptAccess {
		const row = this.#reader(session);
		if (row === undefined || !this.#open(row) || !row.scopes.some((each) => same(each, which)))
			throw new Refused("Nobody lets you read that now.");
		return row;
	}
	async #put(row: KeptAccess): Promise<void> {
		this.#accesses.set(row.id, row);
		await this.#keep.putAccess(row);
		this.#changed();
	}
}
