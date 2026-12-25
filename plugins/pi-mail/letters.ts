// What the person writes, from its first word until it is known to have gone: DESIGN.md, «Enviar». It sends nothing by
// itself: only what a person queued in this run of Pi, once, when its time comes. Whatever is in doubt stays in doubt.

import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { copyFile, readFile, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import type { PersonId } from "@earendil-works/pi-roam/v1";
import { answered, type Original, type Tongue } from "./answer.ts";
import { type Letter, type LetterLine, MOST_BYTES, MOST_PEOPLE, type Sender } from "./contract.ts";
import { fileName, line } from "./decode.ts";
import { Given } from "./given.ts";
import type { How, Mail, State, Tried, Written } from "./letters-store.ts";
import { type Attached, written } from "./mime.ts";
import { world } from "./network.ts";
import { domainOf, isSame, type Someone, someoneOf, unlike } from "./people.ts";
import { clean, plainText, richOf, versions } from "./rich.ts";
import type { SendTrouble } from "./send-troubles.ts";
import { type Handing, hand, SendError } from "./smtp.ts";

/** How long it waits after the person sends it. */
export const UNDO_MS = 10_000;
const DAY = 24 * 60 * 60_000;
const PACE = {
	undo: UNDO_MS,
	/** For the server to keep its own copy first; then, when to try again: until it is there, however long. */
	copy: [8_000, 30_000, 2 * 60_000, 10 * 60_000, 60 * 60_000, 6 * 60 * 60_000],
	/** When to look at the copy of a server that keeps its own. */
	kept: [2_000, 5_000, 20_000, 60_000, 10 * 60_000, 60 * 60_000, 6 * 60 * 60_000],
	/** When to look among the sent for one in doubt. */
	look: [5_000, 60_000, 5 * 60_000, 30 * 60_000, 60 * 60_000],
	patience: 5 * 60_000,
	grace: 8_000,
	/** When what the store couldn't keep is tried again. */
	mend: 3_000,
	/** What is asked of the sent, before a second try goes. */
	ask: 15_000,
};
export type LettersPace = Partial<typeof PACE>;
const step = (at: "queued" | "sending" | "given" | "handed" | "accepted" | "sent") => world().step?.(at);

export type LettersKeep = {
	readonly all: () => Promise<readonly Written[]>;
	readonly one: (id: string) => Promise<Written | undefined>;
	readonly swap: (was: number, row: Written) => Promise<boolean>;
	readonly drop: (id: string, was: number) => Promise<boolean>;
	readonly froms: () => Promise<readonly Tried[]>;
	readonly mark: (row: Tried) => Promise<void>;
};
/** What it needs of the accounts (`hub.ts`). */
export type Post = {
	readonly senders: (owner: PersonId) => Omit<Sender, "stands">[];
	/** Every address the person wrote down as theirs. */
	readonly mine: (owner: PersonId) => string[];
	/** Whether the account is `owner`'s and may write from there. */
	readonly may: (owner: PersonId, account: string, address: string) => boolean;
	readonly signedAs: (account: string, address: string) => string;
	readonly way: (account: string) => Promise<Pick<Handing, "way" | "users" | "login"> | undefined>;
	/** Whether its server keeps what goes out. */
	readonly keeps: (account: string) => boolean;
	/** The account's own address, which its server always lets through. */
	readonly main: (account: string) => string;
	/** Whom the copy among the sent is from; `undefined`: there is none. */
	readonly sentFrom: (account: string, msgid: string) => Promise<string | undefined>;
	/** The same, of a copy that the server had kept by itself; `undefined`: it hadn't, and now there is ours. */
	readonly keepSent: (account: string, msgid: string, mail: Buffer, at: number) => Promise<string | undefined>;
	/** A message by the name agents' sources give it. */
	readonly named: (owner: PersonId, account: string, of: { thread: string; key: string }) => number | undefined;
	readonly wantSent: (account: string) => void;
	/** `got`: the person's own address in it, that it came to or was sent from. */
	readonly original: (
		owner: PersonId,
		message: number,
	) => Promise<Original & { readonly account: string; readonly thread: string; readonly got: string }>;
	readonly file: (
		owner: PersonId,
		message: number,
		part: string,
	) => Promise<{ path: string; size: number; name: string }>;
};
type Seen = {
	readonly id: string;
	readonly rev: number;
	readonly account: string;
	readonly from: string;
	readonly to: readonly Someone[];
	readonly cc: readonly Someone[];
	readonly bcc: readonly Someone[];
	readonly subject: string;
};
const TYPES: Readonly<Record<string, string>> = {
	...{ pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif" },
	...{ webp: "image/webp", heic: "image/heic", txt: "text/plain", csv: "text/csv", zip: "application/zip" },
	...{ mp3: "audio/mpeg", mp4: "video/mp4", mov: "video/quicktime", ics: "text/calendar" },
	docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
const EMPTY: Mail = {
	...{ how: "new", fromName: "", fromAddress: "", to: [], cc: [], bcc: [], subject: "", body: "", quote: null },
	unfit: "",
	...{ quoted: false, answers: "", refs: [], instead: null, files: [] },
};
const IDLE: ReadonlySet<State> = new Set(["draft", "failed"]);

export class Letters {
	readonly #keep: LettersKeep;
	readonly #post: Post;
	readonly #given: Given;
	readonly #folder: string;
	readonly #changed: () => void;
	readonly #pace: typeof PACE;
	readonly #rows = new Map<string, Written>();
	readonly #timers = new Map<string, NodeJS.Timeout>();
	readonly #going = new Map<string, Promise<void>>();
	readonly #froms = new Map<string, Tried>();
	/** Taken back, whatever the store says: these don't go. */
	readonly #held = new Set<string>();
	/** What the store couldn't keep yet, by letter: all of it, as a later failure says nothing of the one before. */
	readonly #owed = new Map<string, ((row: Written) => Partial<Written> | undefined)[]>();
	readonly #cut = new AbortController();
	#stopping = false;
	#last = 0;
	/** How each stood is known: before that, nothing is written nor sent. */
	#ready = false;

	constructor(parts: { keep: LettersKeep; post: Post; folder: string; changed: () => void; pace?: LettersPace }) {
		this.#keep = parts.keep;
		this.#post = parts.post;
		this.#folder = join(parts.folder, "files");
		this.#given = new Given(join(parts.folder, "given"));
		this.#changed = parts.changed;
		this.#pace = { ...PACE, ...(world().pace as LettersPace), ...parts.pace };
	}
	/** Says of each how it stands after whatever happened, and sends none. Reading goes on if it can't: only this waits. */
	async start(): Promise<void> {
		try {
			await this.#begin();
			this.#ready = true;
		} catch (error) {
			world().heard?.(error);
			this.#rows.clear();
		}
		this.#changed();
	}
	async #begin(): Promise<void> {
		mkdirSync(this.#folder, { recursive: true, mode: 0o700 });
		for (const row of await this.#keep.all()) this.#rows.set(row.id, row);
		for (const row of await this.#keep.froms()) this.#froms.set(fromKey(row.account, row.address), row);
		const given = this.#given.open();
		const now = Date.now();
		for (const { id } of [...this.#rows.values()]) {
			const fate = given.get(id);
			const row = await this.#change(id, (row) => {
				if (fate?.fate === "sent")
					return row.state === "sent" ? undefined : { state: "sent", at: fate.at, trouble: "" };
				if (fate !== undefined || row.state === "handed")
					return row.state === "unknown" ? undefined : { state: "unknown", doubt: true };
				return row.state === "queued" || row.state === "sending"
					? { state: row.doubt ? "unknown" : "failed", trouble: "stopped", code: "", people: [] }
					: undefined;
			});
			if (row === undefined) continue;
			const old = now - row.changed;
			if (
				(row.state === "draft" && row.rev === 0 && row.mail.files.length === 0 && old > DAY) ||
				// Its words stay as long as they are nowhere else.
				(row.state === "sent" && row.copied && old > 30 * DAY) ||
				// Its account was taken away, and with it what was to be done there.
				(row.state === "sent" && this.#post.main(row.account) === "")
			)
				await this.#drop(row);
			else this.#follow(row, 0);
		}
		for (const [id, { at }] of given) if (!this.#rows.has(id) && now - at > 30 * DAY) await this.#given.forget(id);
		const used = new Set([...this.#rows.values()].flatMap(({ mail }) => mail.files.map(({ id }) => id)));
		for (const name of readdirSync(this.#folder))
			if (!used.has(name)) rmSync(join(this.#folder, name), { force: true });
	}
	/** What a server has whole is waited for a little: its answer is the only one there will be. */
	async stop(): Promise<void> {
		this.#stopping = true;
		for (const timer of this.#timers.values()) clearTimeout(timer);
		const wait = async (ms: number) => {
			const { promise, resolve } = Promise.withResolvers<void>();
			const timer = setTimeout(resolve, ms);
			await Promise.race([promise, Promise.allSettled(this.#going.values())]);
			clearTimeout(timer);
		};
		await wait(this.#pace.grace);
		this.#cut.abort();
		await wait(1_000);
	}

	/** Changes a row from what it is now; `undefined` from `fn`: leaves it. Answers how it is. */
	async #change(id: string, fn: (row: Written) => Partial<Written> | undefined): Promise<Written | undefined> {
		for (;;) {
			const row = this.#rows.get(id);
			if (row === undefined) return undefined;
			const part = fn(row);
			if (part === undefined) return row;
			const next = { ...row, ...part, stamp: row.stamp + 1, changed: Date.now() };
			if (await this.#keep.swap(row.stamp, next)) {
				// Another change of this same row may have come in meanwhile, from here too.
				if ((this.#rows.get(id)?.stamp ?? 0) < next.stamp) this.#rows.set(id, next);
				this.#changed();
				return next;
			}
			const now = await this.#keep.one(id);
			if (now === undefined) this.#rows.delete(id);
			else this.#rows.set(id, now);
		}
	}
	async #drop({ id, stamp, mail }: Written): Promise<boolean> {
		if (!(await this.#keep.drop(id, stamp))) return false;
		this.#rows.delete(id);
		// What says that it was given stays: this may come back, from a backup or after a cut.
		for (const file of mail.files) await rm(join(this.#folder, file.id), { force: true });
		this.#changed();
		return true;
	}
	/**
	 * As `#change`, for what can't be told to anybody if the store fails: tried again until it is kept, so nothing says
	 * for ever that it is on its way.
	 */
	async #settle(id: string, fn: (row: Written) => Partial<Written> | undefined): Promise<void> {
		if (this.#owed.has(id)) {
			this.#owe(id, fn);
			return this.#mend(id);
		}
		try {
			const row = await this.#change(id, fn);
			if (row !== undefined) this.#follow(row, 0);
		} catch (error) {
			world().heard?.(error);
			this.#owe(id, fn);
		}
	}
	/** Each of these knows by itself the row it is about: the others leave it. */
	#owe(id: string, fn: (row: Written) => Partial<Written> | undefined): void {
		this.#owed.set(id, [...(this.#owed.get(id) ?? []), fn]);
		this.#mendLater(id);
	}
	/** By a clock of its own: it neither takes the place of what is to go nor of a look, nor they its. */
	#mendLater(id: string): void {
		this.#later(`${id} mend`, this.#pace.mend, () => this.#mend(id));
	}
	async #mend(id: string): Promise<void> {
		const owed = this.#owed.get(id) ?? [];
		try {
			// It may have been kept, and only the word of it lost.
			const now = await this.#keep.one(id);
			if (now === undefined) this.#rows.delete(id);
			else this.#rows.set(id, now);
			const row = await this.#change(id, (row) => {
				for (const fn of owed) {
					const part = fn(row);
					if (part !== undefined) return part;
				}
				return undefined;
			});
			const left = (this.#owed.get(id) ?? []).filter((fn) => !owed.includes(fn));
			if (left.length > 0) return void this.#owed.set(id, left);
			this.#owed.delete(id);
			this.#changed();
			// Another one may have been sent meanwhile: its own time is already set.
			if (row !== undefined && row.state !== "queued") this.#follow(row, 0);
		} catch (error) {
			world().heard?.(error);
			this.#mendLater(id);
		}
	}
	#mine(owner: PersonId, id: string): Written | undefined {
		const row = this.#rows.get(id);
		return row?.owner === owner ? row : undefined;
	}

	// Writing.

	lines(owner: PersonId): LetterLine[] {
		const recent = Date.now() - DAY;
		return [...this.#rows.values()]
			.filter(
				({ owner: of, state, rev, changed, mail, copied, note }) =>
					of === owner &&
					(state !== "draft" || rev > 0 || mail.files.length > 0) &&
					(state !== "sent" || (note !== "told" && (changed > recent || !copied || note !== ""))),
			)
			.sort((a, b) => b.changed - a.changed)
			.map((row) => ({
				...{ id: row.id, rev: row.rev, files: row.mail.files.length, account: row.account },
				...{ thread: row.thread, home: row.home },
				to: [...row.mail.to, ...row.mail.cc, ...row.mail.bcc].map(({ address }) => address).join(", "),
				subject: row.mail.subject,
				start: line(plainText(row.mail.body), 160),
				...{ note: row.note === "told" ? ("" as const) : row.note, from: row.mail.fromAddress, went: row.went },
				...{ changed: row.changed, copied: row.copied, ...fateOf(row) },
			}));
	}
	letter(owner: PersonId, id: string): Letter | undefined {
		const row = this.#mine(owner, id);
		return row === undefined ? undefined : this.#told(row);
	}
	#told(row: Written): Letter {
		const { account, mail } = row;
		return letterOf(row, this.#stands(account, mail.fromAddress), this.#post.main(account));
	}
	/** The account's own address needs no proof. */
	#stands(account: string, address: string): Letter["stands"] {
		if (address === "" || isSame(address, this.#post.main(account))) return "yes";
		return this.#froms.get(fromKey(account, address))?.stands ?? "new";
	}
	senders(owner: PersonId): Sender[] {
		return this.#post.senders(owner).map((each) => ({ ...each, stands: this.#stands(each.account, each.address) }));
	}
	async #mark(account: string, address: string, stands: Tried["stands"]): Promise<void> {
		if (isSame(address, this.#post.main(account)) || this.#stands(account, address) === stands) return;
		// No trace of a copy says nothing against what one said, for or against.
		if (stands === "taken" && this.#stands(account, address) !== "new") return;
		const row = { account, address: address.toLowerCase(), stands, at: Date.now() };
		await this.#keep.mark(row);
		this.#froms.set(fromKey(account, address), row);
		this.#changed();
	}
	async begin(
		owner: PersonId,
		asked: {
			account: string;
			message?: number | undefined;
			/** In place of `message`. */
			of?: { thread: string; key: string } | undefined;
			how: How;
			text?: string | undefined;
		} & Tongue,
	): Promise<Letter> {
		if (!this.#ready) throw new SendError("server");
		const { how, text = "", of } = asked;
		const message = asked.message ?? (of === undefined ? undefined : this.#post.named(owner, asked.account, of));
		// Never another one in its place.
		if (of !== undefined && message === undefined) throw new SendError("state");
		const words = text.trim() === "" ? "" : clean(richOf(text.trim()));
		const now = Date.now();
		const row: Written = {
			...{ id: randomUUID(), owner, account: "", thread: "", home: "", of: "", state: "draft", rev: 0, stamp: 1 },
			...{ made: now, changed: now, at: 0, msgid: "", run: "", doubt: false, copied: false, note: "", went: "" },
			...{ trouble: "", code: "", people: [], mail: { ...EMPTY, how } },
		};
		const senders = this.#post.senders(owner);
		let from = senders.find(({ account }) => account === asked.account);
		if (message !== undefined && how !== "new") {
			const original = await this.#post.original(owner, message);
			const { account, thread, msgid, got } = original;
			from =
				senders.find((each) => each.account === account && isSame(each.address, got)) ??
				(got !== "" && this.#post.may(owner, account, got)
					? { account, address: got, name: this.#post.signedAs(account, got) }
					: senders.find((each) => each.account === account));
			row.thread = thread;
			row.home = account;
			row.of = msgid;
			// Another tab, another day: one draft for each message and way of answering it.
			const before = [...this.#rows.values()].find(
				(each) =>
					each.owner === owner &&
					each.state === "draft" &&
					each.thread === thread &&
					each.of === msgid &&
					each.mail.how === how,
			);
			if (before !== undefined) {
				if (words === "") return this.#told(before);
				const kept = await this.#change(before.id, ({ state, rev, mail }) =>
					state !== "draft" || mail.body.startsWith(words)
						? undefined
						: { rev: rev + 1, mail: { ...mail, body: `${words}${mail.body}` } },
				);
				if (kept !== undefined) return this.#told(kept);
			}
			// Known not to go out from there: from another would show it to whoever gets it, so the person says which.
			if (from !== undefined && isSame(from.address, got) && this.#stands(account, got) === "no") {
				from = undefined;
				row.mail.unfit = got;
			}
			Object.assign(row.mail, answered(original, how, [...this.#post.mine(owner), got], asked));
		} else if (from === undefined && new Set(senders.map(({ account }) => account)).size === 1) [from] = senders;
		row.account = from?.account ?? "";
		if (words !== "") row.rev = 1;
		row.mail = {
			...row.mail,
			...{ fromAddress: from?.address ?? "", fromName: from?.name ?? "", body: words },
		};
		// Before it is kept: another tab that asks meanwhile gets this one.
		this.#rows.set(row.id, row);
		if (!(await this.#keep.swap(0, row).catch(() => false))) {
			this.#rows.delete(row.id);
			throw new SendError("server");
		}
		this.#changed();
		return this.#told(row);
	}
	async keep(
		owner: PersonId,
		{
			id,
			rev,
			account,
			from,
			to,
			cc,
			bcc,
			subject,
			body,
			quoted,
		}: Seen & { readonly body: string; readonly quoted: boolean },
	): Promise<{ kind: "kept"; rev: number } | { kind: "changed"; letter: Letter } | { kind: "gone" }> {
		if (this.#mine(owner, id) === undefined) return { kind: "gone" };
		const may = this.#post.may(owner, account, from);
		let done = false;
		const row = await this.#change(id, (row) => {
			done = IDLE.has(row.state) && row.rev === rev;
			if (!done) return undefined;
			return {
				...{ state: "draft", trouble: "", code: "", people: [], rev: rev + 1, account: may ? account : "" },
				mail: {
					...row.mail,
					...{ fromAddress: may ? from : "", fromName: may ? this.#post.signedAs(account, from) : "" },
					...{ to: real(to), cc: real(cc), bcc: real(bcc) },
					...{ subject: line(subject, 500), body: clean(body), quoted: quoted && row.mail.quote !== null },
				},
			};
		});
		if (row === undefined) return { kind: "gone" };
		return done ? { kind: "kept", rev: row.rev } : { kind: "changed", letter: this.#told(row) };
	}
	/** What was to be told once of one that went, was. */
	async noticed(owner: PersonId, id: string): Promise<void> {
		if (this.#mine(owner, id) === undefined) return;
		await this.#change(id, ({ state, note, copied }) =>
			// Without a copy there would be more to tell, and it was told.
			state === "sent" && (note !== "" || !copied) ? { note: copied ? "" : "told" } : undefined,
		);
	}
	/** The account isn't here any more: what went out from it has nothing left to do or to tell. */
	async left(account: string): Promise<void> {
		for (const row of [...this.#rows.values()])
			if (row.account === account && row.state === "sent") {
				for (const timer of [row.id, `${row.id} mend`]) clearTimeout(this.#timers.get(timer));
				// If it can't be now, as Pi starts.
				await this.#drop(row).catch((error: unknown) => world().heard?.(error));
			}
	}
	/** One on its way stays; one in doubt goes from here because the person said so. */
	async discard(owner: PersonId, id: string): Promise<void> {
		for (let row = this.#mine(owner, id); row !== undefined; row = this.#mine(owner, id)) {
			if (!IDLE.has(row.state) && row.state !== "unknown") return;
			if (await this.#drop(row)) return;
			const now = await this.#keep.one(id);
			if (now === undefined) this.#rows.delete(id);
			else this.#rows.set(id, now);
		}
	}

	// Files.

	#room(row: Written | undefined, size: number): Written {
		if (row === undefined || !IDLE.has(row.state)) throw new SendError("files");
		const now = row.mail.files.reduce((sum, file) => sum + file.size, 0);
		if (now + size > MOST_BYTES || row.mail.files.length >= 50) throw new SendError("big");
		return row;
	}
	/** Whether it would fit: asked before it is sent here. */
	fits(owner: PersonId, id: string, size: number): void {
		this.#room(this.#mine(owner, id), size);
	}
	async attach(owner: PersonId, id: string, name: string, put: (path: string) => Promise<void>): Promise<void> {
		this.#room(this.#mine(owner, id), 0);
		const file = randomUUID();
		const path = join(this.#folder, file);
		try {
			await put(`${path}.part`);
			const { size } = await stat(`${path}.part`);
			await rename(`${path}.part`, path);
			await this.#change(id, (row) => {
				const { mail } = this.#room(row, size);
				return { mail: { ...mail, files: [...mail.files, { id: file, name: fileName(name, ""), size }] } };
			});
			if (this.#rows.get(id)?.mail.files.some((each) => each.id === file) !== true) throw new SendError("files");
		} catch (error) {
			for (const each of [path, `${path}.part`]) await rm(each, { force: true });
			throw error;
		}
	}
	async bring(owner: PersonId, id: string, message: number, part: string): Promise<void> {
		const found = await this.#post.file(owner, message, part);
		this.fits(owner, id, found.size);
		await this.attach(owner, id, found.name, (path) => copyFile(found.path, path));
	}
	async detach(owner: PersonId, id: string, file: string): Promise<void> {
		if (this.#mine(owner, id) === undefined) return;
		let taken = false;
		await this.#change(id, ({ state, mail }) => {
			taken = IDLE.has(state) && mail.files.some((each) => each.id === file);
			return taken ? { mail: { ...mail, files: mail.files.filter((each) => each.id !== file) } } : undefined;
		});
		if (taken) await rm(join(this.#folder, file), { force: true });
	}

	// Sending.

	/** Called for a person who pressed it, and nobody else: `server.ts` makes sure. */
	async send(
		owner: PersonId,
		seen: Seen & { readonly files: readonly string[]; readonly again: boolean; readonly sure: boolean },
	): Promise<
		| { kind: "queued"; until: number }
		| { kind: "already"; state: Letter["state"] }
		| { kind: "unsure"; main: string }
		| { kind: "changed"; letter: Letter }
		| { kind: "gone" }
	> {
		if (this.#mine(owner, seen.id) === undefined) return { kind: "gone" };
		if (this.#stopping || !this.#ready) throw new SendError("stopped");
		let answer: "queued" | "already" | "changed" | "unsure" = "already";
		// Never the same for two of them: it is how each is known.
		const at = Math.max(Date.now() + this.#pace.undo, this.#last + 1);
		this.#last = at;
		const queue = (row: Written): Partial<Written> | undefined => {
			answer = "already";
			if (!IDLE.has(row.state) && !(row.state === "unknown" && seen.again)) return undefined;
			answer = "changed";
			if (!isSeen(row, seen)) return undefined;
			this.#check(row);
			answer = "unsure";
			const stands = this.#stands(row.account, row.mail.fromAddress);
			if (!seen.sure && (stands === "new" || stands === "no")) return undefined;
			answer = "queued";
			const { mail, msgid, account } = row;
			return {
				// Known now, if their sent mail was still coming when it was written.
				mail: { ...mail, fromName: this.#post.signedAs(account, mail.fromAddress) || mail.fromName },
				...{ state: "queued", at, run: "", trouble: "", code: "", people: [] },
				msgid: msgid || `<${randomUUID()}@${domainOf(mail.fromAddress)}>`,
			};
		};
		let row: Written | undefined;
		try {
			row = await this.#change(seen.id, queue);
		} catch (error) {
			if (error instanceof SendError) throw error;
			world().heard?.(error);
			// The person is told that it doesn't go: so it doesn't, also if it was kept and only the word of it lost.
			this.#owe(seen.id, (row) =>
				row.state === "queued" && row.at === at ? { state: row.doubt ? "unknown" : "draft", at: 0 } : undefined,
			);
			throw new SendError("store");
		}
		if (row === undefined) return { kind: "gone" };
		if (answer === "already") return { kind: "already", state: stateOf(row.state) };
		if (answer === "changed") return { kind: "changed", letter: this.#told(row) };
		if (answer === "unsure") return { kind: "unsure", main: this.#post.main(row.account) };
		this.#held.delete(row.id);
		step("queued");
		this.#later(row.id, this.#pace.undo, () => this.#go(row.id, at));
		return { kind: "queued", until: at };
	}
	async unsend(owner: PersonId, id: string): Promise<boolean> {
		if (this.#mine(owner, id) === undefined) return false;
		const now = this.#rows.get(id);
		if (now?.state !== "queued" || !this.#timers.has(id)) return false;
		// First here: if the store can't keep it now, it doesn't go all the same.
		this.#held.add(id);
		clearTimeout(this.#timers.get(id));
		this.#timers.delete(id);
		// Sent again and thought better of: whether it went the first time is as unknown as it was.
		await this.#settle(id, ({ state, doubt, at }) =>
			state === "queued" && at === now.at ? { state: doubt ? "unknown" : "draft", at: 0 } : undefined,
		);
		return true;
	}
	#check({ owner, account, mail }: Written): void {
		const people = [...mail.to, ...mail.cc, ...mail.bcc];
		if (people.length === 0 || people.length > MOST_PEOPLE) throw new SendError("people");
		const wrong = people.filter((each) => someoneOf(each)?.address !== each.address);
		if (wrong.length > 0) throw new SendError("people", { people: wrong.map(({ address }) => address) });
		if (!this.#post.may(owner, account, mail.fromAddress)) throw new SendError("from");
	}
	#later(id: string, ms: number, fn: () => Promise<unknown>): void {
		clearTimeout(this.#timers.get(id));
		if (this.#stopping) return;
		const timer = setTimeout(() => {
			this.#timers.delete(id);
			const going = fn()
				.catch(() => undefined)
				.then(() => {
					if (this.#going.get(id) === going) this.#going.delete(id);
				});
			this.#going.set(id, going);
		}, ms);
		timer.unref();
		this.#timers.set(id, timer);
	}
	/** Its time came: `at` is the one it was queued with. */
	async #go(id: string, at: number): Promise<void> {
		const run = randomUUID();
		const mine = (row: Written | undefined): row is Written => row?.run === run;
		if (this.#held.has(id)) return;
		let row: Written | undefined;
		try {
			row = await this.#change(id, (row) =>
				row.state === "queued" && row.at === at ? { state: "sending", run, at: Date.now() } : undefined,
			);
		} catch (error) {
			world().heard?.(error);
			// Nothing was given to anybody.
			const lost = (now: Written) =>
				(now.state === "queued" && now.at === at) || (mine(now) && now.state === "sending");
			await this.#settle(id, (now) =>
				lost(now) ? { state: now.doubt ? "unknown" : "failed", trouble: "store", code: "", people: [] } : undefined,
			);
			return;
		}
		if (!mine(row)) return;
		step("sending");
		// A second try: if the first turned up among the sent meanwhile, there is no second one.
		if (row.doubt && (await this.#inTime(this.#look(row)))) return;
		try {
			this.#check(row);
			const way = await this.#post.way(row.account);
			if (way === undefined) throw new SendError("account");
			await hand({
				...{ ...way, from: row.mail.fromAddress, stopped: this.#cut.signal, patience: this.#pace.patience },
				to: unlike([...row.mail.to, ...row.mail.cc, ...row.mail.bcc]).map(({ address }) => address),
				mail: await this.#whole(row, false),
				giving: async () => {
					// Both, and the one on disk first: from here on it may have gone.
					await this.#given.say(id, "given", row.at);
					step("given");
					const now = await this.#change(id, (now) =>
						mine(now) && now.state === "sending" ? { state: "handed" } : undefined,
					).catch((error: unknown) => {
						world().heard?.(error);
						throw new SendError("store");
					});
					step("handed");
					return mine(now) && now.state === "handed";
				},
			});
		} catch (error) {
			const { trouble, code, people, unknown } =
				error instanceof SendError
					? error
					: new SendError("server", { unknown: this.#rows.get(id)?.state === "handed" });
			// Told no by the server, or never given to it: only then nothing of this try is left.
			if (!unknown && !row.doubt) await this.#given.forget(id).catch(() => undefined);
			// Its server said so of this address.
			if (trouble === "from") await this.#mark(row.account, row.mail.fromAddress, "no").catch(() => undefined);
			const { doubt } = row;
			await this.#settle(id, (now) =>
				mine(now) && now.state !== "sent"
					? {
							...{ state: unknown || doubt ? "unknown" : "failed", doubt: unknown || doubt },
							...{ trouble, code, people: [...people] },
						}
					: undefined,
			);
			return;
		}
		step("accepted");
		await this.#given.say(id, "sent", row.at).catch(() => undefined);
		await this.#settle(id, (now) =>
			// `unknown`: said by another run of this plugin, which took over while this one waited for the answer.
			mine(now) && now.state !== "sent" ? { state: "sent", trouble: "", code: "", people: [] } : undefined,
		);
		step("sent");
	}
	async #whole({ msgid, at, mail }: Written, own: boolean): Promise<Buffer> {
		const files: Attached[] = [];
		for (const { id, name, size } of mail.files) {
			const bytes = await readFile(join(this.#folder, id)).catch(() => undefined);
			if (bytes?.length !== size) throw new SendError("files");
			files.push({
				name,
				bytes,
				type: TYPES[/\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? ""] ?? "application/octet-stream",
			});
		}
		const { to, cc, bcc, subject, answers, refs, quote, quoted, body, how } = mail;
		return written({
			...{
				msgid,
				at,
				from: { name: mail.fromName, address: mail.fromAddress },
				to,
				cc,
				subject,
				answers,
				refs,
				files,
			},
			...(own ? { bcc, own } : {}),
			...versions(body, quoted && quote !== null ? quote : undefined, how !== "forward"),
		});
	}

	// After.

	/** What is left to do for one that isn't in the person's hands: `tries`, how many times it was tried. */
	#follow(row: Written, tries: number): void {
		const { id, state, copied } = row;
		const again = (paces: readonly number[], fn: () => Promise<boolean>, always = false) => {
			if (!always && Date.now() - row.at > DAY && tries >= paces.length) return;
			this.#later(id, paces[Math.min(tries, paces.length - 1)]!, async () => {
				const done = await fn().catch(() => false);
				const now = this.#rows.get(id);
				if (!done && now !== undefined && now.state === state) this.#follow(now, tries + 1);
			});
		};
		if (state === "unknown") again(this.#pace.look, () => this.#look(row));
		if (state === "sent" && !copied) {
			const keeps = this.#post.keeps(row.account);
			if (keeps && tries === 0) this.#post.wantSent(row.account);
			again(keeps ? this.#pace.kept : this.#pace.copy, () => this.#copy(row, keeps), true);
		}
	}
	/** Not longer than a person waits; no answer is none. */
	async #inTime(asked: Promise<boolean>): Promise<boolean> {
		const { promise, resolve } = Promise.withResolvers<boolean>();
		const timer = setTimeout(() => resolve(false), this.#pace.ask);
		const found = await Promise.race([asked.catch(() => false), promise]);
		clearTimeout(timer);
		return found;
	}
	/** Among the sent, it went, and nothing else goes. Not there, it says nothing: not every server keeps what goes out. */
	async #look({ id, account, msgid }: Written): Promise<boolean> {
		if ((await this.#post.sentFrom(account, msgid)) === undefined) return false;
		await this.#given.say(id, "sent", Date.now());
		const now = await this.#change(id, ({ state, doubt }) => {
			if (state === "unknown") return { state: "sent", trouble: "", code: "", people: [] };
			// The person had asked for a second one: it isn't needed, and they are told.
			if (doubt && (state === "queued" || state === "sending"))
				return { state: "sent", trouble: "", code: "", people: [], note: "found" };
			return undefined;
		});
		if (now?.state !== "sent") return false;
		this.#follow(now, 0);
		return true;
	}
	/** Its copy is among the sent, by the server's hand or by ours, and what that one says of how it went is kept. */
	async #copy(row: Written, keeps: boolean): Promise<boolean> {
		const { id, account, msgid, at, mail } = row;
		const from = keeps
			? await this.#post.sentFrom(account, msgid)
			: await this.#post.keepSent(account, msgid, await this.#whole(row, true), at);
		if (keeps && from === undefined) return false;
		if (from === undefined) await this.#mark(account, mail.fromAddress, "taken");
		else if (isSame(from, mail.fromAddress)) await this.#mark(account, mail.fromAddress, "yes");
		else if (from !== "") {
			await this.#mark(account, mail.fromAddress, "no");
			await this.#change(id, ({ state }) => (state === "sent" ? { note: "swapped", went: from } : undefined));
		}
		await this.#emptied(row);
		return true;
	}
	/** It went and is among the sent: what stays here is only that it did. */
	async #emptied({ id }: Written): Promise<void> {
		let files: Mail["files"] = [];
		await this.#change(id, ({ state, mail }) => {
			if (state !== "sent") return undefined;
			files = mail.files;
			return { copied: true, mail: { ...mail, body: "", quote: null, files: [] } };
		});
		for (const file of files) await rm(join(this.#folder, file.id), { force: true });
	}
}

const fromKey = (account: string, address: string): string => `${account} ${address.toLowerCase()}`;
const real = (people: readonly Someone[]): Someone[] => unlike(people.flatMap((each) => someoneOf(each) ?? []));
const stateOf = (state: State): Letter["state"] => (state === "handed" ? "sending" : state);
const fateOf = ({ state, at, trouble, code, people }: Written) => ({
	...{ state: stateOf(state), at, code, people: [...people] },
	...(trouble === "" ? {} : { trouble: trouble as SendTrouble }),
});
function letterOf(row: Written, stands: Letter["stands"], main: string): Letter {
	const { id, rev, account, thread, mail } = row;
	const { how, fromName, fromAddress, to, cc, bcc, subject, body, quote, quoted, files, instead, unfit } = mail;
	return {
		...{ stands, main, unfit },
		...{ id, rev, account, thread, how, from: { name: fromName, address: fromAddress }, to, cc, bcc },
		...{ subject, body, quote, quoted, files, instead, ...fateOf(row) },
	};
}
/** Whether what the person had in front of them is what is kept, to whom above all. */
function isSeen({ rev, account, mail }: Written, seen: Seen & { readonly files: readonly string[] }): boolean {
	const people = (all: readonly Someone[]) => all.map(({ address }) => address).join("\n");
	return (
		rev === seen.rev &&
		account === seen.account &&
		mail.fromAddress === seen.from &&
		mail.subject === line(seen.subject, 500) &&
		(["to", "cc", "bcc"] as const).every((each) => people(mail[each]) === people(seen[each])) &&
		mail.files.map(({ id }) => id).join() === seen.files.join()
	);
}
