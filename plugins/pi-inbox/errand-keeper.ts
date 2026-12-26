// Whose errands there are and how each goes. With nothing of Pi's: who makes a session, gives it words and hears of it
// is told from outside (errands.server.ts).

import type { PersonId } from "@earendil-works/pi-roam/v1";
import type { Asked, Errand, Whom } from "./errand-contract.ts";

/** One that ended and was seen is forgotten after so long; and any, much later. */
const SEEN_MS = 7 * 86_400_000;
const OLD_MS = 60 * 86_400_000;
/** Idle, with no answer, for so long: it won't come. What was just placed takes a moment to begin. */
const GRACE_MS = 15_000;
/** What the person reads when it can't be given: said as it is. */
export class NotGiven extends Error {}

export type Heard = { readonly state: "waiting" | "working" | "answered" | "ended" | "unknown"; readonly text: string };
/** Who asks, as Pi says it. */
export type By = { readonly person: PersonId; readonly name: string };
export type Parts = {
	readonly keep: {
		readonly put: (person: PersonId, errand: Errand) => Promise<void>;
		readonly drop: (person: PersonId, ids: readonly string[]) => Promise<void>;
		readonly remember: (person: PersonId, source: string, whom: Whom) => Promise<void>;
	};
	/** The session it is for: made now, or the one there is, if the person may ask something of it. */
	readonly session: (by: By, asked: Asked) => Promise<{ readonly session: string; readonly name: string }>;
	/** As the person. The same `id` is placed once. */
	readonly send: (by: By, session: string, asked: Asked) => Promise<void>;
	/** How each of these sessions is, from what Pi knows without waking any; left out: it is gone. */
	readonly facts: (sessions: readonly string[]) => Promise<ReadonlyMap<string, "working" | "idle" | "failed">>;
	readonly hear: (session: string, id: string) => Promise<Heard>;
	readonly changed: () => void;
	readonly now?: () => number;
	readonly heard?: (error: unknown) => void;
};
type Mine = { readonly errands: Map<string, Errand>; readonly last: Map<string, Whom> };

export class ErrandKeeper {
	readonly #parts: Parts;
	readonly #people = new Map<PersonId, Mine>();
	readonly #now: () => number;
	/** Since when each is idle with no answer. */
	readonly #lost = new Map<string, number>();
	/** One at a time, each person's: a second press finds the first. */
	readonly #turns = new Map<PersonId, Promise<unknown>>();
	#looking: Promise<void> | undefined;
	constructor(parts: Parts) {
		this.#parts = parts;
		this.#now = parts.now ?? Date.now;
	}
	load(
		errands: readonly { readonly person: PersonId; readonly errand: Errand }[],
		last: readonly { readonly person: PersonId; readonly last: { readonly source: string; readonly whom: Whom } }[],
	): void {
		for (const { person, errand } of errands) this.#of(person).errands.set(errand.id, errand);
		for (const { person, last: one } of last) this.#of(person).last.set(one.source, one.whom);
	}
	#of(person: PersonId): Mine {
		const mine = this.#people.get(person) ?? { errands: new Map(), last: new Map() };
		this.#people.set(person, mine);
		return mine;
	}
	view(person: PersonId) {
		const { errands, last } = this.#of(person);
		return {
			errands: [...errands.values()].sort((a, b) => b.at - a.at),
			last: [...last].map(([source, whom]) => ({ source, whom })),
		};
	}
	get busy(): boolean {
		return [...this.#people.values()].some(({ errands }) => [...errands.values()].some(isOpen));
	}
	async #put(person: PersonId, errand: Errand): Promise<Errand> {
		await this.#parts.keep.put(person, errand);
		this.#of(person).errands.set(errand.id, errand);
		this.#parts.changed();
		return errand;
	}
	give(by: By, asked: Asked): Promise<Errand> {
		const { person } = by;
		const turn = (this.#turns.get(person) ?? Promise.resolve()).then(() => this.#give(by, asked));
		this.#turns.set(
			person,
			turn.catch(() => undefined),
		);
		return turn;
	}
	async #give(by: By, asked: Asked): Promise<Errand> {
		const { person } = by;
		const mine = this.#of(person);
		const before = mine.errands.get(asked.id);
		if (before !== undefined && before.state !== "starting") return before;
		const { id, source, conversation, who, subject, draft, whom } = asked;
		// Made already and not told yet: that one, and not another.
		const at = before ?? {
			...{ id, source, conversation, who, subject, draft, seen: false, ended: 0, at: this.#now() },
			...{ state: "starting" as const, ...(await this.#parts.session(by, asked)) },
		};
		if (before === undefined) await this.#put(person, at);
		await this.#parts.send(by, at.session, asked);
		// What was asked before of the same is over: this is who has it.
		const old = [...mine.errands.values()].filter(
			(each) => each.id !== id && each.source === source && each.conversation === conversation,
		);
		if (old.length > 0) {
			await this.#parts.keep.drop(
				person,
				old.map(({ id }) => id),
			);
			for (const each of old) mine.errands.delete(each.id);
		}
		mine.last.set(source, whom);
		await this.#parts.keep.remember(person, source, whom);
		return this.#put(person, { ...at, state: "working" });
	}
	/** Of the person's own: nobody else's are found. */
	one(person: PersonId, id: string): Errand | undefined {
		return this.#of(person).errands.get(id);
	}
	async see(person: PersonId, id: string, seen: boolean): Promise<void> {
		const errand = this.one(person, id);
		if (errand !== undefined && errand.seen !== seen) await this.#put(person, { ...errand, seen });
	}
	/** Two at once are one. */
	look(): Promise<void> {
		this.#looking ??= this.#look()
			.catch((error: unknown) => this.#parts.heard?.(error))
			.finally(() => {
				this.#looking = undefined;
			});
		return this.#looking;
	}
	async #look(): Promise<void> {
		const all = [...this.#people].flatMap(([person, { errands }]) =>
			[...errands.values()].map((errand) => ({ person, errand })),
		);
		const now = this.#now();
		for (const { person, errand } of all) {
			const { ended, seen, at, id } = errand;
			if (!(ended > 0 && seen && now - ended > SEEN_MS) && now - at <= OLD_MS) continue;
			await this.#parts.keep.drop(person, [id]);
			this.#of(person).errands.delete(id);
		}
		const open = all.filter(({ errand }) => errand.state === "working");
		if (open.length === 0) return;
		const facts = await this.#parts.facts([...new Set(open.map(({ errand }) => errand.session))]);
		for (const { person, errand } of open)
			try {
				const { session, id } = errand;
				const how = facts.get(session);
				if (how === "working") {
					this.#lost.delete(id);
					continue;
				}
				const end = async (state: "answered" | "failed" | "stopped") => {
					this.#lost.delete(id);
					// Given to somebody else meanwhile: there is nothing to say of it.
					if (this.one(person, id)?.state === "working") await this.#put(person, { ...errand, state, ended: now });
				};
				if (how === undefined) {
					await end("stopped");
					continue;
				}
				const { state } = await this.#parts.hear(session, id);
				if (state === "answered") await end("answered");
				else if (state === "working") this.#lost.delete(id);
				else {
					const since = this.#lost.get(id) ?? now;
					this.#lost.set(id, since);
					if (now - since >= GRACE_MS) await end(how === "failed" ? "failed" : "stopped");
				}
			} catch (error) {
				// Its worker is starting, or was just replaced: the next look asks again.
				this.#parts.heard?.(error);
			}
	}
}
export const isOpen = ({ state }: Errand): boolean => state === "starting" || state === "working";
