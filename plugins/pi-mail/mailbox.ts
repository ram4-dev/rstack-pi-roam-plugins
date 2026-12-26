// One account's connection: it keeps the copy here like the mail server's folders, and tells the server what the person
// did. One connection an account, waiting on the inbox. The server is always right: a cut leaves work written down
// here, taken up again by asking the server first how things stand. Nothing is ever erased there: «delete» moves to
// the trash, and a message is only taken from a folder once it is known to be in the other.

import { createWriteStream, rmSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { cidOf, fileName, line, type Own, ownOf, startOf } from "./decode.ts";
import {
	type Flags,
	type Index,
	LIMITS,
	type Part,
	type Pending,
	type Person,
	type Row,
	type Seen,
	type Shape,
	type Text,
} from "./index-db.ts";
import { OWN_COPY } from "./mime.ts";
import { placeOf, world } from "./network.ts";
import { PORT } from "./providers.ts";
import { SIGNS, type Signs, signsIn } from "./signs.ts";
import {
	codeOf,
	MailError,
	NEEDS_PERSON,
	SAME_FOR_ALL,
	type Trouble,
	type Try,
	triesOf,
	troubleOf,
} from "./trouble.ts";
import {
	type FetchMessageObject,
	type FetchQueryObject,
	ImapFlow,
	type ImapFlowOptions,
	type ListResponse,
	type MailboxObject,
	type MessageAddressObject,
	type MessageStructureObject,
} from "./vendor/mail-libs.cjs";

export type Login = { readonly pass: string } | { readonly accessToken: string; readonly expires: number };
export type Status = {
	/** `waiting`: it tries again by itself; `stopped`: only the person can solve it. */
	readonly state: "connecting" | "on" | "waiting" | "stopped";
	readonly trouble: Trouble | undefined;
	/** How the last sign-in was answered, if it was refused. */
	readonly tries: readonly Try[];
	/** The first copy is still coming. */
	readonly filling: boolean;
	/** Acts the server refused, which show again as they were. */
	readonly refused: number;
	readonly synced: number;
};

const BATCH = 200;
const STARTS = 300;
const SENT_MS = 60_000;
/** How many of the newest have their flags compared one by one, where the server can't say what changed. */
const COMPARED = 1_000;
const PACE = {
	/** Everything is looked at again this often, whatever the server announces. */
	round: 15 * 60_000,
	/** Between two batches of the first copy: the disk and the line are others' too. */
	rest: 150,
	first: 5_000,
	most: 15 * 60_000,
	/** A server's certificate or name isn't mended in seconds. */
	slow: 15 * 60_000,
	tries: 4,
};
export type Pace = Partial<typeof PACE>;
/** Nothing a few seconds change, or that a new try makes worse. */
const SLOW: ReadonlySet<Trouble> = new Set(["certificate", "host", "notPublic", "tooMany"]);

const ROLES: Readonly<Record<string, string>> = {
	"\\Inbox": "inbox",
	"\\Sent": "sent",
	"\\Drafts": "drafts",
	"\\Trash": "trash",
	"\\Junk": "junk",
	"\\Archive": "archive",
	"\\All": "all",
	"\\Flagged": "starred",
	"\\Important": "important",
};
/** What the parser gives for a set of numbers, short. */
export function rangeOf(uids: readonly number[]): string {
	const sorted = [...uids].sort((a, b) => a - b);
	const parts: string[] = [];
	for (let at = 0; at < sorted.length; ) {
		let end = at;
		while (sorted[end + 1] === sorted[end]! + 1) end += 1;
		parts.push(end === at ? `${sorted[at]}` : `${sorted[at]}:${sorted[end]}`);
		at = end + 1;
	}
	return parts.join(",");
}

type Parts = {
	readonly index: Index;
	readonly acc: number;
	readonly host: string;
	/** Who to sign in as, in the order to try. */
	readonly users: readonly string[];
	readonly login: () => Promise<Login>;
	/** One of `users` was let in. */
	readonly entered?: (user: string) => void;
	readonly changed: () => void;
	/** One account's first copy at a time. */
	readonly turn: <T>(fn: () => Promise<T>) => Promise<T>;
	readonly pace?: Pace;
};

/** Whether the server said hello. */
const greeted = (client: ImapFlow): boolean => client.greeting !== undefined;

/** Connects, and answers the client signed in. */
export async function connect(
	{ host, users, login }: Pick<Parts, "host" | "users" | "login">,
	more: ImapFlowOptions = {},
): Promise<{ readonly client: ImapFlow; readonly user: string }> {
	const { address, port } = await placeOf(host, PORT);
	const { ca } = world();
	const given = await login();
	const { expires, ...auth } = { expires: undefined, ...given };
	const tries: Try[] = [];
	for (const [at, user] of users.entries()) {
		const client = new ImapFlow({
			...{ host: address, port, secure: true, servername: host, logger: false, emitLogs: false },
			tls: { rejectUnauthorized: true, minVersion: "TLSv1.2", ...(ca === undefined ? {} : { ca }) },
			auth: { user, ...auth },
			...{ connectionTimeout: 30_000, greetingTimeout: 15_000, maxIdleTime: 9 * 60_000, autoIdleDelay: 2_000 },
			// A hostile or broken server fills no memory.
			...{ maxLiteralSize: 80 * 1024 * 1024, maxLineLength: 16 * 1024 * 1024, maxResponseSize: 96 * 1024 * 1024 },
			...(expires === undefined ? {} : { sessionExpires: expires }),
			...more,
		});
		// Told by the call that fails, or by `close`.
		client.on("error", () => undefined);
		try {
			await client.connect();
			return { client, user };
		} catch (error) {
			client.close();
			world().heard?.(error);
			const trouble = troubleOf(error);
			// Before the server greeted there was no sign-in: another name changes nothing.
			if (!greeted(client)) throw new MailError(trouble);
			tries.push({ as: user.includes("@") ? "full" : "short", code: codeOf(error) });
			// Whatever else the first name got, a refusal or a slammed door, the next has its own chance.
			if (SAME_FOR_ALL.has(trouble) || at === users.length - 1) throw new MailError(trouble, tries);
		}
	}
	throw new MailError("password");
}

export class Mailbox {
	readonly #parts: Parts;
	readonly #pace: typeof PACE;
	readonly #stopped = new AbortController();
	#client: ImapFlow | undefined;
	#status: Status = { state: "connecting", trouble: undefined, tries: [], filling: false, refused: 0, synced: 0 };
	#poked = Promise.withResolvers<void>();
	/** Folders to look at, by id. */
	readonly #wanted = new Map<number, { deep: boolean }>();
	/** What is older than what is here, by folder, for this connection. */
	readonly #older = new Map<number, number[]>();
	#done: Promise<void> | undefined;

	constructor(parts: Parts) {
		this.#parts = parts;
		this.#pace = { ...PACE, ...parts.pace };
	}
	get status(): Status {
		return this.#status;
	}
	#say(part: Partial<Status>): void {
		this.#status = { ...this.#status, ...part };
		this.#parts.changed();
	}
	start(): void {
		this.#done ??= this.#run();
	}
	async stop(): Promise<void> {
		this.#stopped.abort();
		this.poke();
		this.#client?.close();
		await this.#done;
	}
	/** Looks again now. */
	poke(): void {
		this.#poked.resolve();
		this.#poked = Promise.withResolvers<void>();
	}
	want(folder: number, deep = false): void {
		this.#wanted.set(folder, { deep: deep || this.#wanted.get(folder)?.deep === true });
		this.poke();
	}
	/** Whether the person answered from another program: not oftener than each minute. */
	lookAtSent(): void {
		const sent = this.#parts.index.folders(this.#parts.acc).find(({ role }) => role === "sent");
		if (sent !== undefined && Date.now() - sent.synced > SENT_MS) this.want(sent.id);
	}
	seenRefusals(): void {
		if (this.#status.refused > 0) this.#say({ refused: 0 });
	}

	async #run(): Promise<void> {
		let wait = this.#pace.first;
		while (!this.#stopped.signal.aborted) {
			const began = Date.now();
			let trouble: Trouble | undefined;
			let tries: readonly Try[] = [];
			try {
				this.#say({ state: "connecting" });
				await this.#session();
			} catch (error) {
				world().heard?.(error);
				trouble = troubleOf(error);
				tries = triesOf(error);
			}
			this.#client?.close();
			this.#client = undefined;
			this.#older.clear();
			if (this.#stopped.signal.aborted) return;
			// It worked a while: a session simply ended.
			if (this.#status.state === "on" && Date.now() - began > 60_000) {
				wait = this.#pace.first;
				if (trouble === undefined || trouble === "network") {
					await this.#sleep(1_000);
					continue;
				}
			}
			trouble ??= "network";
			const stopped = NEEDS_PERSON.has(trouble);
			this.#say({ state: stopped ? "stopped" : "waiting", trouble, tries, filling: false });
			const slow = SLOW.has(trouble);
			await this.#sleep(stopped ? undefined : (slow ? this.#pace.slow : wait) * (0.8 + Math.random() * 0.4));
			wait = Math.min(wait * 2, this.#pace.most);
		}
	}
	/** Until then, or until poked. */
	async #sleep(ms: number | undefined): Promise<void> {
		const poked = this.#poked.promise;
		if (ms === undefined) return poked;
		const { promise, resolve } = Promise.withResolvers<void>();
		const timer = setTimeout(resolve, ms);
		await Promise.race([poked, promise]);
		clearTimeout(timer);
	}

	async #session(): Promise<void> {
		const { index, acc } = this.#parts;
		const { client, user } = await connect(this.#parts);
		if (this.#stopped.signal.aborted) return client.close();
		this.#parts.entered?.(user);
		this.#client = client;
		let closed = false;
		client.on("close", () => {
			closed = true;
			this.poke();
		});
		await this.#list(client);
		const inbox = index.folders(acc).find(({ role }) => role === "inbox");
		if (inbox === undefined) throw new MailError("server");
		const told = ({ path }: { path: string }) => {
			if (path === inbox.path) this.want(inbox.id);
		};
		client.on("exists", told);
		client.on("expunge", told);
		client.on("flags", (event: { path: string }) => {
			told(event);
			// Answered from elsewhere, the mail's marks change here first: the answer is among the sent.
			this.lookAtSent();
		});
		this.#say({ state: "on", trouble: undefined, tries: [] });
		let round = 0;
		let next = 0;
		for (;;) {
			if (Date.now() >= next) {
				// Every few rounds, and on each new connection, compared whole.
				const deep = round % 4 === 0;
				for (const { id, role, low } of index.folders(acc))
					if (role === "inbox" || role === "sent" || role === "archive" || role === "all" || (low > 0 && deep))
						this.#wanted.set(id, { deep });
				round += 1;
				next = Date.now() + this.#pace.round;
			}
			const poked = this.#poked.promise;
			if (closed || !client.usable) return;
			if (await this.#work(client, inbox.id)) continue;
			// Back to the inbox: there it waits for news.
			if (client.mailbox === false || client.mailbox.path !== inbox.path)
				await this.#in(client, inbox.path, async ({ exists, uidNext, highestModseq = "" }) => {
					// What came while it was in another folder is told by no event.
					const { total, next: known, modseq } = index.folder(inbox.id)!;
					if (exists !== total || (uidNext ?? known) !== known || String(highestModseq) !== modseq)
						this.want(inbox.id);
				});
			if (closed || !client.usable) return;
			const due = index.nextDue(acc) ?? Number.POSITIVE_INFINITY;
			const { promise, resolve } = Promise.withResolvers<void>();
			const timer = setTimeout(resolve, Math.max(Math.min(due, next) - Date.now(), 50));
			await Promise.race([poked, promise]);
			clearTimeout(timer);
		}
	}

	/** Does one thing of what there is; `false`: nothing was left. */
	async #work(client: ImapFlow, inbox: number): Promise<boolean> {
		const { index, acc } = this.#parts;
		const act = index.pending(acc, Date.now());
		if (act !== undefined) {
			await this.#act(client, act);
			this.#parts.changed();
			return true;
		}
		const id = this.#wanted.has(inbox) ? inbox : this.#wanted.keys().next().value;
		if (id !== undefined) {
			const { deep } = this.#wanted.get(id)!;
			this.#wanted.delete(id);
			if (index.folder(id) !== undefined) await this.#sync(client, id, deep);
			this.#say({ synced: Date.now() });
			return true;
		}
		// Mails from before this was asked: a few at a time, and before the older ones of the first copy.
		const unsigned = index.unsigned(inbox, BATCH);
		if (unsigned.length > 0) {
			await this.#sign(client, inbox, unsigned);
			this.#parts.changed();
			await new Promise((resolve) => setTimeout(resolve, this.#pace.rest));
			return true;
		}
		const short = index
			.folders(acc)
			.filter(({ id: each, low, more, want }) => low > 0 && more === 1 && index.count(each) < want)
			.sort((a, b) => Number(b.role === "inbox") - Number(a.role === "inbox"))[0];
		if (short !== undefined) {
			if (!this.#status.filling) this.#say({ filling: true });
			await this.#parts.turn(() => this.#fill(client, short.id));
			this.#parts.changed();
			await new Promise((resolve) => setTimeout(resolve, this.#pace.rest));
			return true;
		}
		if (this.#status.filling) this.#say({ filling: false });
		return false;
	}

	async #list(client: ImapFlow): Promise<void> {
		const listed = await client.list();
		const roles = new Set<string>();
		const roleOf = ({ specialUse, path }: ListResponse): string => {
			const role = path.toUpperCase() === "INBOX" ? "inbox" : (ROLES[specialUse ?? ""] ?? "");
			if (role === "" || roles.has(role)) return "";
			roles.add(role);
			return role;
		};
		this.#parts.index.setFolders(
			this.#parts.acc,
			listed
				.filter(({ flags }) => !flags.has("\\Noselect") && !flags.has("\\NonExistent"))
				// The server's own word for a folder's use before a guess by its name.
				.sort((a, b) => Number(b.specialUseSource === "extension") - Number(a.specialUseSource === "extension"))
				.map((each) => ({
					path: each.path,
					name: line(each.path.split(each.delimiter || "/").join("/"), 200),
					role: roleOf(each),
				})),
		);
	}

	async #in<T>(client: ImapFlow, path: string, fn: (box: MailboxObject) => Promise<T>): Promise<T> {
		const lock = await client.getMailboxLock(path);
		try {
			if (client.mailbox === false) throw new MailError("server");
			return await fn(client.mailbox);
		} finally {
			lock.release();
		}
	}
	async #numbers(client: ImapFlow, range: string): Promise<number[]> {
		const found = await client.search({ uid: range }, { uid: true });
		if (found === undefined || found === false) throw new MailError(client.usable ? "server" : "network");
		return found.sort((a, b) => a - b);
	}

	/** Makes the copy of a folder like the server's, but for what is older than the copy. */
	async #sync(client: ImapFlow, id: number, deep: boolean): Promise<void> {
		const { index, acc } = this.#parts;
		await this.#in(client, index.folder(id)!.path, async (box) => {
			const validity = String(box.uidValidity);
			if (index.folder(id)!.validity !== validity) {
				index.resetFolder(id, validity);
				this.#older.delete(id);
			}
			const { low, next, total, modseq } = index.folder(id)!;
			const now = box.highestModseq === undefined || box.noModseq === true ? "" : String(box.highestModseq);
			if (low === 0) {
				const all = box.exists === 0 ? [] : await this.#numbers(client, "1:*");
				this.#older.set(id, all);
				index.setFolder(id, {
					...{ next: Math.max(box.uidNext ?? 0, (all.at(-1) ?? 0) + 1), modseq: now, total: box.exists },
					...{ more: all.length > 0 ? 1 : 0, synced: Date.now() },
				});
				if (all.length > 0) await this.#take(client, id);
				await this.#starts(client, id);
				return;
			}
			// `*` is the last one, however old.
			const arrived = (await this.#numbers(client, `${next}:*`)).filter((uid) => uid >= next);
			for (let at = 0; at < arrived.length; at += BATCH)
				index.add(acc, id, await this.#fetch(client, rangeOf(arrived.slice(at, at + BATCH))), true);
			const known = index.uids(id);
			if (deep || box.exists !== total + arrived.length) {
				const there = new Set(await this.#numbers(client, `${low}:*`));
				const alone = [...known].filter(([, { kept }]) => kept === 0).map(([uid]) => uid);
				if (alone.length > 0) for (const uid of await this.#numbers(client, rangeOf(alone))) there.add(uid);
				index.gone([...known].filter(([uid]) => !there.has(uid)).map(([, { id: row }]) => row));
			}
			if (now === "" || modseq === "" || deep) await this.#compare(client, id, deep ? low : undefined);
			// Also when its count seems the same: what is announced doesn't always bring the new one.
			else await this.#compare(client, id, low, BigInt(modseq));
			index.setFolder(id, {
				...{ next: Math.max(next, (arrived.at(-1) ?? 0) + 1), modseq: now, total: box.exists, synced: Date.now() },
			});
			await this.#starts(client, id);
		});
	}
	/** Flags and labels: of all from `low`, or of the newest; `since`: only what changed since then. */
	async #compare(client: ImapFlow, id: number, low: number | undefined, since?: bigint): Promise<void> {
		const { index } = this.#parts;
		const known = index.uids(id);
		const newest = [...known.keys()].sort((a, b) => b - a).slice(0, COMPARED);
		if (newest.length === 0) return;
		const from = low ?? newest.at(-1)!;
		const labels = client.capabilities.has("X-GM-EXT-1");
		// In pieces, with a rest between: thousands of lines at once would hold up everything else Pi does.
		const all = [...known.keys()].filter((uid) => uid >= from).sort((a, b) => a - b);
		const step = since === undefined ? COMPARED : all.length;
		for (let at = 0; at < all.length; at += step) {
			if (at > 0) await new Promise((resolve) => setTimeout(resolve, this.#pace.rest));
			const read: { id: number; flags: Flags; labels: string[] }[] = [];
			for await (const each of client.fetch(
				`${all[at]}:${all[Math.min(at + step, all.length) - 1]}`,
				{ uid: true, flags: true, ...(labels ? { labels: true } : {}) },
				{ uid: true, ...(since === undefined ? {} : { changedSince: since }) },
			)) {
				const row = known.get(each.uid);
				if (row === undefined) continue;
				const now = flagsOf(each);
				const theirs = [...(each.labels ?? [])];
				const same =
					now.seen === (row.seen === 1) &&
					now.flagged === (row.flagged === 1) &&
					now.deleted === (row.deleted === 1);
				if (!same || (labels && JSON.stringify(theirs) !== row.labels))
					read.push({ id: row.id, flags: now, labels: theirs });
			}
			if (read.length > 0)
				index.batch(() => {
					for (const each of read) index.flags(each.id, each.flags, each.labels);
				});
		}
	}
	/** The next older batch. */
	async #fill(client: ImapFlow, id: number): Promise<void> {
		await this.#in(client, this.#parts.index.folder(id)!.path, async (box) => {
			// Another folder than the one copied: `#sync` starts it over.
			if (String(box.uidValidity) !== this.#parts.index.folder(id)!.validity) return this.want(id);
			await this.#take(client, id);
		});
	}
	async #take(client: ImapFlow, id: number): Promise<void> {
		const { index, acc } = this.#parts;
		const { low, want } = index.folder(id)!;
		let older = this.#older.get(id);
		if (older === undefined || (low > 0 && (older.at(-1) ?? 0) >= low))
			older = low <= 1 ? [] : (await this.#numbers(client, `1:${low - 1}`)).filter((uid) => uid < low);
		const count = Math.min(BATCH, want - index.count(id), older.length);
		const batch = count > 0 ? older.splice(-count) : [];
		this.#older.set(id, older);
		const read = batch.length === 0 ? [] : await this.#fetch(client, rangeOf(batch));
		// Written with how far it goes: a cut leaves no hole.
		index.batch(() => {
			index.add(acc, id, read, true);
			index.setFolder(id, { ...(batch.length === 0 ? {} : { low: batch[0]! }), more: older.length > 0 ? 1 : 0 });
		});
	}

	async #fetch(client: ImapFlow, range: string): Promise<Seen[]> {
		const asked: FetchQueryObject = {
			...{ uid: true, flags: true, envelope: true, bodyStructure: true, internalDate: true, threadId: true },
			headers: ["delivered-to", "x-original-to", "envelope-to", ...SIGNS],
			...(client.capabilities.has("X-GM-EXT-1") ? { labels: true } : {}),
		};
		const read: Seen[] = [];
		for await (const each of client.fetch(range, asked, { uid: true })) read.push(seenOf(each));
		return read;
	}
	/** Only their headers, which leaves them as they are there. */
	async #sign(
		client: ImapFlow,
		id: number,
		rows: readonly { id: number; uid: number; addr: string; msgid: string }[],
	): Promise<void> {
		const { index, acc } = this.#parts;
		await this.#in(client, index.folder(id)!.path, async (box) => {
			// Another folder than the one copied: `#sync` starts it over.
			if (String(box.uidValidity) !== index.folder(id)!.validity) {
				this.want(id);
				await this.#sync(client, id, false);
				return;
			}
			const byUid = new Map(rows.map((each) => [each.uid, each]));
			const read = new Map<number, Signs | undefined>(rows.map((each) => [each.id, undefined]));
			for await (const { uid, headers } of client.fetch(
				rangeOf([...byUid.keys()]),
				{ uid: true, headers: SIGNS },
				{ uid: true },
			)) {
				const row = byUid.get(uid);
				if (row !== undefined) read.set(row.id, signsIn(unfolded(headers), row.addr, row.msgid));
			}
			index.signed(acc, read);
		});
	}
	/** The first words of the newest. */
	async #starts(client: ImapFlow, id: number): Promise<void> {
		const { index } = this.#parts;
		const byPart = new Map<string, { row: Row; text: Text; html: boolean }[]>();
		const starts = new Map<number, string>();
		const own = new Map<number, Own>();
		for (const row of index.startless(id, STARTS)) {
			if (row.folder !== id) continue;
			const { plain, html } = JSON.parse(row.shape) as Shape;
			const text = plain ?? html;
			if (text === undefined) {
				starts.set(row.id, " ");
				own.set(row.id, { text: "", sure: true, near: "" });
			} else byPart.set(text.part, [...(byPart.get(text.part) ?? []), { row, text, html: plain === undefined }]);
		}
		for (const [part, rows] of byPart) {
			const byUid = new Map(rows.map((each) => [each.row.uid, each]));
			for await (const each of client.fetch(
				rangeOf([...byUid.keys()]),
				{ uid: true, bodyParts: [{ key: part, start: 0, maxLength: 3_000 }] },
				{ uid: true },
			)) {
				const found = byUid.get(each.uid);
				const raw = each.bodyParts?.get(part);
				if (found === undefined) continue;
				const { encoding, charset } = found.text;
				if (raw) own.set(found.row.id, ownOf(raw, encoding, charset, found.html, index.answers(found.row)));
				// A space: read, and with nothing to show.
				starts.set(found.row.id, (raw ? startOf(raw, encoding, charset, found.html) : "") || " ");
			}
		}
		if (own.size > 0) index.setOwn(own);
		if (starts.size > 0) index.setStarts(starts);
	}

	// What the person did.

	async #act(client: ImapFlow, asked: Pending): Promise<void> {
		const { index } = this.#parts;
		const folder = index.folder(asked.folder);
		if (folder === undefined) return index.settle(asked.id);
		try {
			await this.#in(client, folder.path, async (box) => {
				const act = await this.#find(client, asked, String(box.uidValidity));
				// Undone while it was looked for; or no longer there: done before a cut, or by another program.
				if (!index.isPending(asked.id)) return;
				if (act === undefined) {
					index.settle(asked.id);
					this.want(asked.folder, true);
					return;
				}
				if (act.act === "move") return this.#move(client, act);
				const set = { uid: true } as const;
				const uid = String(act.uid);
				const labels = { ...set, useLabels: true } as const;
				const told = {
					seen: () => client.messageFlagsAdd(uid, ["\\Seen"], set),
					unseen: () => client.messageFlagsRemove(uid, ["\\Seen"], set),
					flag: () => client.messageFlagsAdd(uid, ["\\Flagged"], set),
					unflag: () => client.messageFlagsRemove(uid, ["\\Flagged"], set),
					label: () => client.messageFlagsAdd(uid, [act.arg], labels),
					unlabel: () => client.messageFlagsRemove(uid, [act.arg], labels),
				}[act.act];
				if (!(await told())) throw new MailError("server");
				index.settle(act.id);
			});
		} catch (error) {
			world().heard?.(error);
			// Cut off: it stays written down, for the next connection.
			if (!client.usable) throw error;
			const tries = asked.tries + 1;
			if (tries < this.#pace.tries) return index.tried(asked.id, { tries, due: Date.now() + 5_000 * 2 ** tries });
			index.settle(asked.id, true);
			this.want(asked.folder, true);
			this.#say({ refused: this.#status.refused + 1 });
		}
	}
	/**
	 * The messages of the open folder that are called `msgid`, by their own header: a server may answer a search with
	 * others, and what one of those says is of no use here.
	 */
	async #called(client: ImapFlow, msgid: string): Promise<FetchMessageObject[]> {
		const found = await client.search({ header: { "message-id": msgid } }, { uid: true });
		if (!found) throw new MailError(client.usable ? "server" : "network");
		const called: FetchMessageObject[] = [];
		for (let at = found.length; at > 0; at -= BATCH)
			for await (const each of client.fetch(
				rangeOf(found.slice(Math.max(at - BATCH, 0), at)),
				{ uid: true, envelope: true, headers: [OWN_COPY.toLowerCase()] },
				{ uid: true },
			))
				if (idOf(each.envelope?.messageId) === msgid) called.push(each);
		// Cut halfway, it says of none that it isn't there.
		if (!client.usable) throw new MailError("network");
		return called;
	}
	/** The act on the message it was meant for: numbers may have been given anew. `undefined`: it isn't there. */
	async #find(client: ImapFlow, act: Pending, validity: string): Promise<Pending | undefined> {
		if (validity === act.validity) {
			const there = await client.fetchOne(String(act.uid), { uid: true, envelope: true }, { uid: true });
			if (!client.usable) throw new MailError("network");
			if (there === false || there === undefined) return undefined;
			if (act.msgid === "" || idOf(there.envelope?.messageId) === act.msgid) return act;
		}
		if (act.msgid === "") return undefined;
		const found = await this.#called(client, act.msgid);
		// None, or several alike: better nothing than the wrong one.
		if (found.length !== 1) return undefined;
		const part = { uid: found[0]!.uid, validity };
		this.#parts.index.tried(act.id, part);
		return { ...act, ...part };
	}
	async #move(client: ImapFlow, act: Pending): Promise<void> {
		const { index, acc } = this.#parts;
		const uid = String(act.uid);
		const target = index.folders(acc).find(({ path }) => path === act.arg);
		if (target === undefined) throw new MailError("server");
		if (target.id === act.folder) return index.settle(act.id);
		let landed: number | undefined;
		// Told before it is done: from here on it can't be undone here.
		index.tried(act.id, { tries: Math.max(act.tries, 1) });
		if (client.capabilities.has("MOVE")) {
			const moved = await client.messageMove(uid, act.arg, { uid: true });
			if (!moved) throw new MailError("server");
			landed = moved.uidMap?.get(act.uid);
		} else {
			if (act.stage === 0) {
				// Copied before a cut? Asked, or there would be two.
				const copied = act.tries > 0 && act.msgid !== "" && (await this.#isIn(client, act));
				if (!copied) {
					const copy = await client.messageCopy(uid, act.arg, { uid: true });
					if (!copy) throw new MailError("server");
					landed = copy.uidMap?.get(act.uid);
				}
				index.tried(act.id, { stage: 1 });
			}
			if (!(await client.messageFlagsAdd(uid, ["\\Deleted"], { uid: true }))) throw new MailError("server");
			// Without UIDPLUS an EXPUNGE takes every message marked, another program's too: it stays marked, and hidden.
			if (client.capabilities.has("UIDPLUS")) await client.messageDelete(uid, { uid: true });
		}
		index.batch(() => {
			index.settle(act.id);
			if (index.row(act.row) === undefined) return;
			if (landed === undefined) index.gone([act.row]);
			else index.moved(act.row, target.id, landed);
		});
		this.want(target.id);
		this.want(act.folder);
	}
	/** Whether the target already has it. The folder is changed for a moment, and back. */
	async #isIn(client: ImapFlow, { arg, msgid, folder }: Pending): Promise<boolean> {
		await client.mailboxOpen(arg);
		try {
			return (await this.#called(client, msgid)).length > 0;
		} finally {
			if (client.usable) await client.mailboxOpen(this.#parts.index.folder(folder)!.path);
		}
	}

	// What the page asks for now.

	#now(): ImapFlow {
		if (this.#client === undefined || !this.#client.usable || this.#status.state !== "on")
			throw new MailError(this.#status.trouble ?? "network");
		return this.#client;
	}
	async #asked<T>(fn: (client: ImapFlow) => Promise<T>): Promise<T> {
		const client = this.#now();
		try {
			return await fn(client);
		} catch (error) {
			throw new MailError(troubleOf(error));
		} finally {
			this.poke();
		}
	}
	/** Makes a folder every program knows by this name. */
	make(path: string): Promise<void> {
		return this.#asked(async (client) => {
			await client.mailboxCreate(path);
			await this.#list(client);
		});
	}
	/** Asks the server for `words`, in its folders `ids`; what it finds joins the copy. */
	find(ids: readonly number[], words: string): Promise<void> {
		return this.#asked(async (client) => {
			const { index, acc } = this.#parts;
			for (const id of ids)
				await this.#in(client, index.folder(id)!.path, async (box) => {
					const { validity } = index.folder(id)!;
					if (validity !== "" && validity !== String(box.uidValidity)) return this.want(id);
					if (validity === "") index.setFolder(id, { validity: String(box.uidValidity) });
					const found =
						(await client.search(client.capabilities.has("X-GM-EXT-1") ? { gmraw: words } : { text: words }, {
							uid: true,
						})) || [];
					const known = index.uids(id);
					const news = found
						.sort((a, b) => b - a)
						.slice(0, 100)
						.filter((uid) => !known.has(uid));
					if (news.length > 0) index.add(acc, id, await this.#fetch(client, rangeOf(news)), false);
				});
		});
	}
	async #text(client: ImapFlow, uid: number, text: Text | undefined): Promise<string> {
		if (text === undefined) return "";
		const { content } = await client.download(String(uid), text.part, { uid: true, maxBytes: 3 * 1024 * 1024 });
		if (content === undefined) return "";
		const parts: Buffer[] = [];
		for await (const part of content) parts.push(part as Buffer);
		return Buffer.concat(parts).toString("utf8");
	}
	/** A message's text, and the pictures it brings inside. */
	body(row: Row): Promise<{ html: string; plain: string; pictures: Record<string, string> }> {
		return this.#asked((client) =>
			this.#in(client, this.#parts.index.folder(row.folder)!.path, async () => {
				const shape = JSON.parse(row.shape) as Shape;
				const html = await this.#text(client, row.uid, shape.html);
				const plain = html === "" ? await this.#text(client, row.uid, shape.plain) : "";
				const pictures: Record<string, string> = {};
				// As the mail names them: `cid:`, often with its signs written as in an address.
				const named = new Set([...html.matchAll(/\bcid:([^"'()\s<>]{1,500})/gi)].map(([, cid]) => cidOf(cid!)));
				let left = 10 * 1024 * 1024;
				for (const { part, cid, type, size } of shape.parts) {
					if (cid === undefined || !/^image\/(png|jpe?g|gif|webp|avif)$/.test(type) || size > left * 1.4) continue;
					if (!named.has(cidOf(cid))) continue;
					const { content } = await client.download(String(row.uid), part, { uid: true, maxBytes: left });
					if (content === undefined) continue;
					const parts: Buffer[] = [];
					for await (const each of content) parts.push(each as Buffer);
					const bytes = Buffer.concat(parts);
					left -= bytes.length;
					pictures[cid] = `data:${type};base64,${bytes.toString("base64")}`;
				}
				return { html, plain, pictures };
			}),
		);
	}
	/** What an answer to it needs, and the copy here doesn't have. */
	origin(row: Row): Promise<{ readonly refs: string[]; readonly replyTo: Person[] }> {
		return this.#asked((client) =>
			this.#in(client, this.#parts.index.folder(row.folder)!.path, async () => {
				const read = await client.fetchOne(
					String(row.uid),
					{ uid: true, envelope: true, headers: ["references", "in-reply-to"] },
					{ uid: true },
				);
				// Another one by that number, or none: an answer to it could go to anybody.
				if (read === false || read === undefined || idOf(read.envelope?.messageId) !== row.msgid)
					throw new MailError(client.usable ? "server" : "network");
				const head = unfolded(read.headers);
				const ids = (name: string) =>
					new RegExp(`^${name}:(.*)$`, "im").exec(head)?.[1]?.match(/<[^<>\s]{1,400}>/g) ?? [];
				const refs = ids("references");
				return {
					refs: (refs.length > 0 ? refs : ids("in-reply-to").slice(0, 1)).filter((id) =>
						/^[\x21-\x7e]+$/.test(id),
					),
					replyTo: (read.envelope?.replyTo ?? []).slice(0, 100).map(person),
				};
			}),
		);
	}
	/** Whom the copy among the sent of what went as `msgid` says it is from; `undefined`: there is none. */
	sentFrom(msgid: string): Promise<string | undefined> {
		return this.#asked(async (client) => (await this.#sent(client, msgid))?.from);
	}
	/** `own`: put there from here, so it says nothing of how it went. */
	async #sent(client: ImapFlow, msgid: string): Promise<{ readonly from: string; readonly own: boolean } | undefined> {
		const { index, acc } = this.#parts;
		const sent = index.folders(acc).find(({ role }) => role === "sent");
		if (sent === undefined) return undefined;
		return this.#in(client, sent.path, async () => {
			const copies = (await this.#called(client, msgid)).map(({ envelope, headers }) => ({
				from: envelope?.from?.[0]?.address ?? "",
				own: new RegExp(`^${OWN_COPY}:`, "im").test(headers?.toString("latin1") ?? ""),
			}));
			if (copies.length === 0) return undefined;
			this.want(sent.id);
			return copies.find(({ own }) => !own) ?? copies[0];
		});
	}
	/** Puts what went out among the sent, unless it is there: then, as `sentFrom` of a copy that the server kept. */
	keepSent(msgid: string, mail: Buffer, at: number): Promise<string | undefined> {
		return this.#asked(async (client) => {
			const { index, acc } = this.#parts;
			const folder = () => index.folders(acc).find(({ role }) => role === "sent");
			if (folder() === undefined) {
				await client.mailboxCreate("Sent");
				await this.#list(client);
			}
			const there = await this.#sent(client, msgid);
			if (there !== undefined) return there.own ? undefined : there.from;
			const sent = folder();
			if (sent === undefined) throw new MailError("server");
			if (!(await client.append(sent.path, mail, ["\\Seen"], new Date(at)))) throw new MailError("server");
			this.want(sent.id);
			return undefined;
		});
	}
	/** What went out from its server is there now: looked for. */
	wantSent(): void {
		for (const { id, role } of this.#parts.index.folders(this.#parts.acc))
			if (role === "sent" || role === "all") this.want(id);
	}
	/** Brings a file whole to `path`; answers its size. */
	file(row: Row, { part, size }: Part, path: string): Promise<number> {
		// In base64 it is a third longer than what it holds.
		if (size > LIMITS.file * 1.4) throw new MailError("server");
		return this.#asked((client) =>
			this.#in(client, this.#parts.index.folder(row.folder)!.path, async () => {
				const { content } = await client.download(String(row.uid), part, { uid: true, maxBytes: LIMITS.file + 1 });
				if (content === undefined) throw new MailError("server");
				const out = createWriteStream(path, { mode: 0o600 });
				try {
					await pipeline(content, out);
					if (out.bytesWritten > LIMITS.file) throw new MailError("server");
				} catch (error) {
					rmSync(path, { force: true });
					throw error;
				}
				return out.bytesWritten;
			}),
		);
	}
}

const flagsOf = ({ flags }: FetchMessageObject): Flags => ({
	seen: flags?.has("\\Seen") === true,
	flagged: flags?.has("\\Flagged") === true,
	deleted: flags?.has("\\Deleted") === true,
});
const idOf = (id: string | undefined): string => /<[^<>\s]+>/.exec(id ?? "")?.[0]?.slice(0, 400) ?? "";
const person = ({ name, address }: MessageAddressObject): Person => ({
	name: line(name ?? "", 200),
	address: line(address ?? "", 320),
});

const unfolded = (headers: Buffer | undefined): string =>
	headers?.toString("latin1").replace(/\r?\n[ \t]+/g, " ") ?? "";

function seenOf(each: FetchMessageObject): Seen {
	const { uid, envelope = {}, internalDate, headers, threadId, emailId, labels, bodyStructure } = each;
	const msgid = idOf(envelope.messageId);
	const head = unfolded(headers);
	const refs = /^references:(.*)$/im.exec(head)?.[1]?.match(/<[^<>\s]+>/g) ?? [];
	const delivered = [...head.matchAll(/^(?:delivered-to|x-original-to|envelope-to):(.*)$/gim)].flatMap(
		([, value = ""]) => value.match(/[^\s<>,;"]+@[^\s<>,;"]+/g) ?? [],
	);
	const [to, cc] = [envelope.to ?? [], envelope.cc ?? []].map((all) => all.slice(0, 100).map(person)) as [
		Person[],
		Person[],
	];
	const sender = envelope.from?.[0] === undefined ? { name: "", address: "" } : person(envelope.from[0]);
	const at = new Date(internalDate ?? envelope.date ?? 0).getTime();
	return {
		...{ uid, msgid, gid: labels === undefined ? "" : (emailId ?? "") },
		thread: threadId ?? (refs[0]?.slice(0, 400) || idOf(envelope.inReplyTo) || msgid || `${uid} ${at}`),
		...{ at: Number.isFinite(at) ? at : 0, flags: flagsOf(each), labels: [...(labels ?? [])] },
		...{ from: sender, to, cc },
		// Last who sent it: what the person sent themselves, from which address.
		heard: [
			...new Set([
				...delivered,
				...to.map(({ address }) => address),
				...cc.map(({ address }) => address),
				sender.address,
			]),
		]
			.filter((address) => address.includes("@"))
			.slice(0, 30),
		subject: line(envelope.subject ?? "", 500),
		signs: signsIn(head, sender.address, msgid),
		shape: shapeOf(bodyStructure),
	};
}
/** Which parts are the text and which are files. */
export function shapeOf(root: MessageStructureObject | undefined): Shape {
	let html: Text | undefined;
	let plain: Text | undefined;
	const parts: Part[] = [];
	const visit = (node: MessageStructureObject, related: boolean): void => {
		const type = node.type.toLowerCase();
		if (node.childNodes !== undefined && type.startsWith("multipart/")) {
			for (const child of node.childNodes) visit(child, related || type === "multipart/related");
			return;
		}
		const part = node.part ?? "1";
		const attached = node.disposition?.toLowerCase() === "attachment";
		const name = node.dispositionParameters?.filename ?? node.parameters?.name;
		const text = {
			...{
				part,
				encoding: (node.encoding ?? "").toLowerCase(),
				charset: (node.parameters?.charset ?? "").toLowerCase(),
			},
		};
		if (!attached && name === undefined && type === "text/html" && html === undefined) html = text;
		else if (!attached && name === undefined && type === "text/plain" && plain === undefined) plain = text;
		else if (parts.length < 100) {
			const cid = node.id?.replace(/^<|>$/g, "");
			parts.push({
				...{ part, type: line(type, 100), size: node.size ?? 0, name: fileName(name ?? "", type) },
				...(cid === undefined || cid === "" ? {} : { cid }),
				...(related && !attached && cid !== undefined && type.startsWith("image/") ? { inside: true } : {}),
			});
		}
	};
	if (root !== undefined) visit(root, false);
	return { ...(html === undefined ? {} : { html }), ...(plain === undefined ? {} : { plain }), parts };
}
