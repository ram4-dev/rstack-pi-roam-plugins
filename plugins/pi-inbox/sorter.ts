// Sorting, for whoever turned it on: each new message once, by rules where they are sure and by the model where they
// aren't. Everything that can go wrong ends the same way: nothing is said of that message, and the rule its service has
// always had stays. With it off nothing is read here, and nothing goes out.

import { createHash } from "node:crypto";
import type { PersonId } from "@earendil-works/pi-roam/v1";
import type { Incoming, IncomingSource } from "./incoming.ts";
import { isImportant, type Label, type Said } from "./labels.ts";
import type { Sent } from "./private.ts";
import { ruled } from "./rules.ts";
import type { All, Kept, Lesson, Setting, Spent, Told } from "./sorter-store.ts";

/** What can go out in a day, whatever comes: over either, the rules alone go on until tomorrow. A month is under a dollar. */
export const DAILY = { count: 300, micros: 30_000 } as const;
/** One that failed: the next waits so long. */
const REST_MS = 10 * 60_000;
const ODD = 3;
/** One that couldn't be asked about for so long stays with its service's rule. */
const LATE_MS = 6 * 3_600_000;
export const KEEP_MS = 31 * 86_400_000;
const PRUNE_MS = 86_400_000;

/** `model`: it failed or was late. `login`: it can't be used from here. `host`: it isn't where the person agreed. `most`: the day's. */
export const TROUBLES = ["", "model", "login", "host", "most"] as const;
export type Trouble = (typeof TROUBLES)[number];
/** Nothing went out: why. */
export class NotSent extends Error {
	readonly trouble: Trouble;
	constructor(trouble: Trouble) {
		super(`inbox: not sent, ${trouble}`);
		this.trouble = trouble;
	}
}

/** One question: how much it may cost, told before it goes out; and its answer, `undefined` when it is none of the list. */
export type Asks = (
	setting: Setting,
	sent: Sent,
	signal: AbortSignal,
	/** Called once, right before anything is sent. It rejects: nothing is. */
	may: (micros: number) => Promise<void>,
) => Promise<{ readonly label: Label | undefined; readonly micros: number }>;
export type Keep = {
	readonly settings: () => Promise<readonly Setting[]>;
	readonly set: (row: Setting) => Promise<void>;
	readonly all: (person: PersonId) => Promise<All>;
	readonly keep: (person: PersonId, row: Kept) => Promise<void>;
	readonly tell: (person: PersonId, row: Told, lessons: readonly Lesson[]) => Promise<void>;
	readonly spent: (person: PersonId, day: string) => Promise<Spent>;
	readonly spend: (person: PersonId, day: string, spent: Spent) => Promise<void>;
	readonly prune: (person: PersonId, at: number) => Promise<void>;
};
type Parts = {
	readonly sources: () => readonly IncomingSource[];
	readonly keep: Keep;
	readonly ask: Asks;
	readonly changed: () => void;
	readonly heard?: (error: unknown) => void;
	readonly now?: () => number;
};
type Mine = {
	readonly setting: Setting;
	readonly kept: Map<string, Kept>;
	readonly told: Map<string, Told>;
	readonly lessons: Map<string, boolean>;
	/** Of `day`. */
	spent: Spent;
	day: string;
	trouble: Trouble;
	rest: number;
	/** Answers in a row that were none of the list. */
	odd: number;
	pruned: number;
	/** Cut when it is turned off: what is out is let go of. */
	readonly off: AbortController;
};
/** What a row is to be, instead of what its service says. `said`: `""`, by the person themselves. */
export type Verdict = {
	readonly source: string;
	readonly conversation: string;
	/** Up to which of its messages: with a later one, it isn't known yet. */
	readonly at: number;
	readonly important: boolean;
	readonly said: Said | "";
};

/** What anything of a service is kept by: no address, number or id of anybody is written down. */
export const nameOf = (...parts: readonly string[]): string =>
	createHash("sha256").update(JSON.stringify(parts)).digest("base64url");
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

export class Sorter {
	readonly #parts: Parts;
	readonly #now: () => number;
	readonly #on = new Map<PersonId, Mine>();
	readonly #last = new Map<PersonId, Setting>();
	#turn: Promise<unknown> = Promise.resolve();
	#looking: Promise<void> | undefined;

	constructor(parts: Parts) {
		this.#parts = parts;
		this.#now = parts.now ?? Date.now;
	}
	async start(): Promise<void> {
		for (const row of await this.#parts.keep.settings()) {
			this.#last.set(row.person, row);
			if (row.on) this.#on.set(row.person, await this.#mine(row));
		}
	}
	stop(): void {
		for (const { off } of this.#on.values()) off.abort();
		this.#on.clear();
	}
	async #mine(setting: Setting): Promise<Mine> {
		const { kept, told, lessons } = await this.#parts.keep.all(setting.person);
		const day = dayOf(this.#now());
		return {
			setting,
			kept: new Map(kept.map((row) => [row.message, row])),
			told: new Map(told.map((row) => [row.conversation, row])),
			lessons: new Map(lessons.map((row) => [row.lesson, row.important])),
			...{ day, spent: await this.#parts.keep.spent(setting.person, day) },
			...{ trouble: "", rest: 0, odd: 0, pruned: 0, off: new AbortController() },
		};
	}
	#next<T>(fn: () => Promise<T>): Promise<T> {
		const mine = this.#turn.then(fn);
		this.#turn = mine.catch(() => undefined);
		return mine;
	}

	get busy(): boolean {
		return this.#on.size > 0;
	}
	view(person: PersonId) {
		const mine = this.#on.get(person);
		const last = this.#last.get(person);
		const { count, micros } = mine?.spent ?? { count: 0, micros: 0 };
		return {
			...{ on: mine !== undefined, trouble: mine?.trouble ?? ("" as const), count, micros },
			...{ provider: last?.provider ?? "", model: last?.model ?? "", host: last?.host ?? "" },
		};
	}
	/** Only what comes from now on: never what there was. Off, it is so at once, whatever becomes of keeping it. */
	turn(person: PersonId, to: { provider: string; model: string; host: string } | undefined): Promise<void> {
		const before = this.#on.get(person);
		before?.off.abort();
		this.#on.delete(person);
		return this.#next(async () => {
			const last = this.#last.get(person);
			if (to === undefined && last === undefined) return;
			const setting: Setting = {
				...(to ?? { provider: last!.provider, model: last!.model, host: last!.host }),
				// Not what came in this very moment.
				...{ person, on: to !== undefined, since: this.#now() + 1 },
			};
			await this.#parts.keep.set(setting);
			this.#last.set(person, setting);
			if (setting.on) this.#on.set(person, await this.#mine(setting));
			this.#parts.changed();
		});
	}

	/** Looks at what came since the last time; two at once are one. */
	look(): Promise<void> {
		this.#looking ??= this.#look().finally(() => {
			this.#looking = undefined;
		});
		return this.#looking;
	}
	async #look(): Promise<void> {
		for (const mine of [...this.#on.values()]) {
			let changed = false;
			for (const source of this.#parts.sources())
				try {
					const all = await source.incoming(mine.setting.person, mine.setting.since);
					// The oldest first: what waits the longest.
					for (const each of all.toReversed()) {
						if (mine.off.signal.aborted) break;
						if (mine.kept.has(nameOf(source.id, each.message))) continue;
						changed = (await this.#one(mine, source, each)) || changed;
					}
				} catch (error) {
					// That service isn't there now, or this can't be kept: its rules go on.
					this.#parts.heard?.(error);
				}
			if (!mine.off.signal.aborted && this.#now() - mine.pruned > PRUNE_MS) {
				mine.pruned = this.#now();
				const from = this.#now() - KEEP_MS;
				await this.#parts.keep.prune(mine.setting.person, from).catch(this.#parts.heard);
				for (const [message, { at }] of mine.kept) if (at < from) mine.kept.delete(message);
			}
			if (changed) this.#parts.changed();
		}
	}
	/** Whether there is something new to tell of it. */
	async #one(mine: Mine, source: IncomingSource, each: Incoming): Promise<boolean> {
		const { person } = mine.setting;
		const message = nameOf(source.id, each.message);
		const put = async (said: Said | "", important: boolean) => {
			const row = { message, at: each.at, said, important };
			await this.#parts.keep.keep(person, row);
			mine.kept.set(message, row);
		};
		const say = async (label: Label) => {
			const said: Said = label === "scam" && (await source.known(person, each.who)) ? "careful" : label;
			await put(said, mine.lessons.get(nameOf(source.id, each.who, said)) ?? isImportant(said));
		};
		const rule = ruled(each);
		if (rule.kind === "leave") await put("", false);
		else if (rule.kind === "label") await say(rule.label);
		else {
			const now = this.#now();
			if (now - each.at > LATE_MS) await put("", false);
			else if (now >= mine.rest) return this.#asked(mine, rule.sent, put, say);
			// Resting: it isn't sent yet, and may be when it goes on.
			else return false;
		}
		return true;
	}
	async #asked(
		mine: Mine,
		sent: Sent,
		put: (said: Said | "", important: boolean) => Promise<void>,
		say: (label: Label) => Promise<void>,
	): Promise<boolean> {
		const { person } = mine.setting;
		const before = mine.trouble;
		let reserved = 0;
		let out = false;
		const spend = async (count: number, micros: number) => {
			mine.spent = { count: mine.spent.count + count, micros: Math.max(0, mine.spent.micros + micros) };
			await this.#parts.keep.spend(person, mine.day, mine.spent);
		};
		try {
			const { label, micros } = await this.#parts.ask(mine.setting, sent, mine.off.signal, async (most) => {
				const today = dayOf(this.#now());
				if (today !== mine.day) {
					mine.day = today;
					mine.spent = await this.#parts.keep.spent(person, today);
				}
				if (mine.spent.count >= DAILY.count || mine.spent.micros + most > DAILY.micros) throw new NotSent("most");
				// Written down before it goes: whatever happens then, it is counted, and never sent twice.
				reserved = most;
				await spend(1, most);
				await put("", false);
				mine.off.signal.throwIfAborted();
				out = true;
			});
			await spend(0, micros - reserved);
			if (mine.off.signal.aborted) return false;
			mine.odd = label === undefined ? mine.odd + 1 : 0;
			if (label !== undefined) await say(label);
			// One that keeps on saying something else isn't worth its price.
			if (mine.odd >= ODD) throw new Error("inbox: the model answers none of the words");
			mine.trouble = "";
		} catch (error) {
			if (mine.off.signal.aborted) return false;
			this.#parts.heard?.(error);
			mine.trouble = error instanceof NotSent ? error.trouble : "model";
			mine.rest = this.#now() + REST_MS;
		}
		return out || mine.trouble !== before;
	}

	/** What each conversation with something not read is, of those of which all is known. */
	async verdicts(person: PersonId): Promise<Verdict[]> {
		const mine = this.#on.get(person);
		if (mine === undefined) return [];
		const found: Verdict[] = [];
		for (const source of this.#parts.sources())
			for (const [conversation, all] of await this.#unread(mine, source)) {
				const verdict = this.#verdict(mine, source.id, conversation, all);
				if (verdict !== undefined) found.push(verdict);
			}
		return found;
	}
	async #unread({ setting: { person, since }, told }: Mine, source: IncomingSource) {
		// What was said of an older one is known too; the rest of what is older only says that it is there.
		const from = told.size === 0 ? since : Math.min(since, this.#now() - KEEP_MS);
		const all = await source.incoming(person, from).catch((error: unknown) => {
			this.#parts.heard?.(error);
			return [];
		});
		return Map.groupBy(all, ({ conversation }) => conversation);
	}
	/** `all`: newest first. */
	#verdict(mine: Mine, source: string, conversation: string, all: readonly Incoming[]): Verdict | undefined {
		const told = mine.told.get(nameOf(source, conversation));
		const said = all.map((each) => {
			const { said = "", important = false } = mine.kept.get(nameOf(source, each.message)) ?? {};
			if (told !== undefined && each.at <= told.at)
				return { sure: true, said: "" as const, important: told.important };
			return { sure: said !== "", said: said as Said | "", important };
		});
		const one = { source, conversation, at: all[0]!.at };
		// One that matters is enough, whatever came after it.
		const matters = said.find(({ sure, important }) => sure && important);
		if (matters !== undefined) return { ...one, important: true, said: matters.said };
		const older = all.some((each) => each.older) && (told === undefined || told.important);
		if (older || said.some(({ sure }) => !sure)) return undefined;
		return { ...one, important: false, said: said[0]!.said };
	}
	/** The person says that a conversation is important or isn't: so it is, and what was said of it, of that sender, is learnt. */
	async correct(person: PersonId, of: { source: string; conversation: string; important: boolean }): Promise<void> {
		const mine = this.#on.get(person);
		const source = this.#parts.sources().find(({ id }) => id === of.source);
		if (mine === undefined || source === undefined) return;
		const all = (await this.#unread(mine, source)).get(of.conversation) ?? [];
		const lessons = new Map<string, Lesson>();
		for (const { message, who } of all) {
			const { said = "", important = false } = mine.kept.get(nameOf(source.id, message)) ?? {};
			const lesson = nameOf(source.id, who, said);
			// Said the other way before, it is unlearnt.
			if (said === "" || (important === of.important && !mine.lessons.has(lesson))) continue;
			lessons.set(lesson, { lesson, important: of.important });
		}
		const row = {
			conversation: nameOf(source.id, of.conversation),
			at: Math.max(this.#now(), all[0]?.at ?? 0),
			important: of.important,
		};
		await this.#parts.keep.tell(person, row, [...lessons.values()]);
		mine.told.set(row.conversation, row);
		for (const { lesson, important } of lessons.values()) mine.lessons.set(lesson, important);
		this.#parts.changed();
	}
}
