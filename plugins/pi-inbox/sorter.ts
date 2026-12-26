// Sorting, for whoever turned it on: each new message once, by rules where they are sure and by the model where they
// aren't. Everything that can go wrong ends the same way: nothing is said of that message, and the rule its service has
// always had stays. With it off nothing is read here, and nothing goes out.

import { createHash } from "node:crypto";
import type { PersonId } from "@earendil-works/pi-roam/v1";
import type { Incoming, IncomingSource, Unread } from "./incoming.ts";
import { isImportant, type Label, type Said } from "./labels.ts";
import type { Sent } from "./private.ts";
import { ruled } from "./rules.ts";
import type { All, Kept, Lesson, Setting, Spent, Told } from "./sorter-store.ts";

/** What can go out in a day, whatever comes: over either, the rules alone go on until tomorrow. A month is under a dollar. */
export const DAILY = { count: 300, micros: 30_000 } as const;
/** Of those, one conversation's at most: a group that talks all day leaves room for the others. */
const EACH = 60;
/** One that failed: the next waits so long. */
const REST_MS = 10 * 60_000;
/** A sender whose messages get answers that are none so many times isn't asked about again that day. */
const ODD = 3;
/** One that couldn't be asked about for so long stays with its service's rule. */
const LATE_MS = 6 * 3_600_000;
export const KEEP_MS = 31 * 86_400_000;
const PRUNE_MS = 86_400_000;
const SALES: ReadonlySet<Label> = new Set(["ad", "scam"]);
/** What a stranger says to make them hurry. */
const PRESSING: ReadonlySet<Label> = new Set(["broken", "money", "due", "emergency", "request"]);
const asksThem = ({ mail, group, text }: Incoming): boolean =>
	!mail && text.includes("?") && (!group || text.includes("@you"));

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

/** Whoever asks was put out in the middle, as Pi does to update a plugin: it says nothing of the model. */
export class Cut extends Error {}
/** So many in a row are no update. */
const CUTS = 3;

/** It was read, muted or put away, or its sender's are never told, right before it was to go. */
class Gone extends Error {}

/**
 * One question: how much it may cost, told before it goes out; and its answer, `undefined` when it is none of the list.
 * `micros` too, when nobody said what it took: then it cost the most it may.
 */
export type Asks = (
	setting: Setting,
	sent: Sent,
	signal: AbortSignal,
	/** Called once, right before anything is sent. It rejects: nothing is. */
	may: (micros: number) => Promise<void>,
) => Promise<{ readonly label: Label | undefined; readonly micros: number | undefined }>;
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
	/** How long one waits before it is looked at. */
	readonly settleMs?: number;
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
	/** One after another, with no answer between them. */
	cuts: number;
	/** Of today, by its name: answers that were none of the list, of a sender; and how many went, of a conversation. */
	readonly odd: Map<string, number>;
	readonly each: Map<string, number>;
	/** Not to be looked at again, by its name: from before it was on or this started, late, or gone. */
	readonly passed: Set<string>;
	/** What came before isn't sent: this wasn't here, or was another version, and nobody knows what was agreed then. */
	readonly from: number;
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
	/** Of one that matters: who and what, for a page that hasn't its row. */
	readonly row?: { readonly who: string; readonly subject: string; readonly start: string; readonly group: boolean };
};

/** What anything of a service is kept by: no address, number or id of anybody is written down. */
export const nameOf = (...parts: readonly string[]): string =>
	createHash("sha256").update(JSON.stringify(parts)).digest("base64url");
/** The day it is where the person is. */
export function dayOf(at: number, zone: string): string {
	const as = (timeZone: string) =>
		new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
	try {
		return as(zone);
	} catch {
		return as("UTC");
	}
}

export class Sorter {
	readonly #parts: Parts;
	readonly #now: () => number;
	readonly #on = new Map<PersonId, Mine>();
	readonly #last = new Map<PersonId, Setting>();
	/** Goes up each time somebody turns it on or off: only the last one counts. */
	readonly #asked = new Map<PersonId, number>();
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
		const day = dayOf(this.#now(), setting.zone);
		return {
			setting,
			kept: new Map(kept.map((row) => [row.message, row])),
			told: new Map(told.map((row) => [row.conversation, row])),
			lessons: new Map(lessons.map((row) => [row.lesson, row.important])),
			...{ day, spent: await this.#parts.keep.spent(setting.person, day) },
			...{
				trouble: "",
				rest: 0,
				cuts: 0,
				pruned: 0,
				from: Math.max(setting.since, this.#now()),
				off: new AbortController(),
			},
			...{ odd: new Map(), each: new Map(), passed: new Set() },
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
	/** As it is pressed, before anything that takes time: `turn` takes it, and does nothing if it was pressed again. */
	press(person: PersonId): number {
		const press = (this.#asked.get(person) ?? 0) + 1;
		this.#asked.set(person, press);
		return press;
	}
	/** Only what comes from now on: never what there was. Off, it is so at once, whatever becomes of keeping it. */
	turn(
		person: PersonId,
		to: { provider: string; model: string; host: string; zone: string } | undefined,
		press = this.press(person),
	): Promise<void> {
		const last = () => this.#asked.get(person) === press;
		if (last()) {
			this.#on.get(person)?.off.abort();
			this.#on.delete(person);
		}
		return this.#next(async () => {
			const before = this.#last.get(person);
			if (!last() || (to === undefined && before === undefined)) return;
			const setting: Setting = {
				...(to ?? before!),
				// Not what came in this very moment.
				...{ person, on: to !== undefined, since: this.#now() + 1 },
			};
			await this.#parts.keep.set(setting);
			this.#last.set(person, setting);
			const mine = setting.on ? await this.#mine(setting) : undefined;
			// Pressed again meanwhile: what was asked last comes next, and this one never was.
			if (mine !== undefined && last()) this.#on.set(person, mine);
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
					const all = await source.unread(mine.setting.person, mine.from);
					// The oldest first: what waits the longest.
					for (const each of all.toReversed()) {
						if (mine.off.signal.aborted) break;
						const name = nameOf(source.id, each.message);
						// What the person said of who writes needs nobody, and may change.
						if (mine.kept.has(name) || mine.passed.has(name) || each.said !== "") continue;
						changed = (await this.#one(mine, source, each, name)) || changed;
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
	#today(mine: Mine): boolean {
		const today = dayOf(this.#now(), mine.setting.zone);
		if (today === mine.day) return false;
		mine.day = today;
		for (const each of [mine.odd, mine.each, mine.passed]) each.clear();
		return true;
	}
	/** Whether there is something new to tell of it. */
	async #one(mine: Mine, source: IncomingSource, each: Unread, message: string): Promise<boolean> {
		const { person } = mine.setting;
		if (this.#today(mine)) mine.spent = await this.#parts.keep.spent(person, mine.day);
		// One just said waits a little: the next one often says what it was about.
		if (each.at >= mine.from && this.#now() - each.at < (this.#parts.settleMs ?? 0)) return false;
		if (each.at < mine.from || this.#now() - each.at > LATE_MS) {
			mine.passed.add(message);
			return false;
		}
		const now = await source.one(person, each);
		if (now === undefined || now.said !== "") return false;
		const put = async (said: Said | "", important: boolean) => {
			const row = { message, at: each.at, said, important };
			await this.#parts.keep.keep(person, row);
			mine.kept.set(message, row);
		};
		const say = async (label: Said) => {
			const lesson = mine.lessons.get(nameOf(source.id, now.who, label));
			await put(label, lesson ?? isImportant(label));
		};
		const known = () => source.known(person, now.who);
		const rule = ruled(now);
		if (rule.kind === "label") await say(rule.label);
		// Believed only of who is surely who it says, and has written for long; told with a doubt, of who has at least that.
		else if (rule.kind === "warns" && (await known()))
			await say(rule.of === "account" && now.proved ? "security" : "careful");
		else if (rule.kind !== "ask") await put("", false);
		else {
			const [sender, conversation] = [nameOf(source.id, now.who), nameOf(source.id, now.conversation)];
			if ((mine.odd.get(sender) ?? 0) >= ODD || (mine.each.get(conversation) ?? 0) >= EACH) {
				mine.passed.add(message);
				return false;
			}
			// Resting: it isn't sent yet, and may be when it goes on.
			if (this.#now() < mine.rest) return false;
			return this.#ask(mine, rule.sent, {
				put,
				still: async () => {
					const then = await source.one(person, each);
					if (then === undefined || then.said !== "") return false;
					const again = ruled(then);
					return again.kind === "ask" && JSON.stringify(again.sent) === JSON.stringify(rule.sent);
				},
				went: () => void mine.each.set(conversation, (mine.each.get(conversation) ?? 0) + 1),
				answer: async (label) => {
					if (label === undefined) return void mine.odd.set(sender, (mine.odd.get(sender) ?? 0) + 1);
					// Asked something in person, it isn't taken out by a guess: the rule of always stays.
					if (!isImportant(label) && !SALES.has(label) && asksThem(now)) return;
					// A stranger that says it is a bank isn't believed; one that has written for long isn't hidden.
					// And a warning of an account is only one if it is proved whose it is: in a chat it never is.
					const doubted =
						label === "scam"
							? await known()
							: label === "security"
								? !(now.proved && (await known()))
								: PRESSING.has(label) && !(await known());
					await say(doubted ? "careful" : label);
				},
			});
		}
		return true;
	}
	async #ask(
		mine: Mine,
		sent: Sent,
		of: {
			readonly put: (said: Said | "", important: boolean) => Promise<void>;
			/** Whether it is as it was, and still for the person. */
			readonly still: () => Promise<boolean>;
			readonly went: () => void;
			readonly answer: (label: Label | undefined) => Promise<void>;
		},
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
				if (mine.spent.count >= DAILY.count || mine.spent.micros + most > DAILY.micros) throw new NotSent("most");
				// Written down before it goes: whatever happens then, it is counted, and never sent twice.
				reserved = most;
				await spend(1, most);
				await of.put("", false);
				// The last thing there is to do: nothing but the sending comes after.
				if (!(await of.still())) {
					await spend(-1, -most);
					throw new Gone();
				}
				mine.off.signal.throwIfAborted();
				out = true;
				of.went();
			});
			// Not said what it took, or not a number: it cost all that was put aside for it.
			if (micros !== undefined && Number.isFinite(micros) && micros > 0)
				await spend(0, Math.ceil(micros) - reserved);
			if (mine.off.signal.aborted) return false;
			await of.answer(label);
			mine.trouble = "";
			mine.cuts = 0;
		} catch (error) {
			if (mine.off.signal.aborted || error instanceof Gone) return false;
			this.#parts.heard?.(error);
			// If it hadn't gone out, it is asked the next time; if it had, it never is again, and its service's rule stays.
			if (error instanceof Cut && ++mine.cuts < CUTS) return out;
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
				if (verdict === undefined) continue;
				const { shows, ...rest } = verdict;
				const one = shows && (await source.one(person, shows).catch(() => undefined));
				found.push({
					...rest,
					...(one === undefined
						? {}
						: { row: { who: one.from, subject: one.subject, start: one.text.slice(0, 200), group: one.group } }),
				});
			}
		return found;
	}
	async #unread({ setting: { person, since }, told }: Mine, source: IncomingSource) {
		// What was said of an older one is known too; the rest of what is older only says that it is there.
		const month = this.#now() - KEEP_MS;
		const from = told.size === 0 ? Math.max(since, month) : Math.min(since, month);
		const all = await source.unread(person, from).catch((error: unknown): readonly Unread[] => {
			this.#parts.heard?.(error);
			return [];
		});
		return Map.groupBy(all, ({ conversation }) => conversation);
	}
	/** `all`: newest first. `shows`: the one that matters. */
	#verdict(
		mine: Mine,
		source: string,
		conversation: string,
		all: readonly Unread[],
	): (Verdict & { readonly shows?: Unread }) | undefined {
		// «Always» and «Never» win over whatever was said, before or after: their service already does as they say.
		const left = all.filter(({ said }) => said !== "never");
		if (left.length === 0 || left.some(({ said }) => said === "always")) return undefined;
		const told = mine.told.get(nameOf(source, conversation));
		const said = left.map((each) => {
			const { said = "", important = false } = mine.kept.get(nameOf(source, each.message)) ?? {};
			if (told !== undefined && each.at <= told.at)
				return { each, sure: true, said: "" as const, important: told.important };
			return { each, sure: said !== "", said: said as Said | "", important };
		});
		const one = { source, conversation, at: all[0]!.at };
		// One that matters is enough, whatever came after it, and however much.
		const matters = said.find(({ sure, important }) => sure && important);
		if (matters !== undefined) return { ...one, important: true, said: matters.said, shows: matters.each };
		const older = left.some((each) => each.older) && (told === undefined || told.important);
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
