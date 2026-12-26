// What is known here of a person's chats: a copy to list and search fast, in Pi's cache folder, which no backup takes.
// The phone has the originals. The keys (`keys.ts`) live in the same file, sealed.

import { chmodSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Chat, Found, Item, Kind, Row as Listed, RowsAsk, View } from "./contract.ts";
import type { Incoming, Unread } from "./inbox.contract.ts";
import { KEYS_SHAPE } from "./keys.ts";
import { dropSpare, rescued, widen } from "./shape.ts";
import { WhatsappError } from "./trouble.ts";
import { jidNormalizedUser } from "./vendor/whatsapp-libs.cjs";
import { type File, type Said, shows } from "./words.ts";

/** The file's, since 0.1.0. What came later is beside it (`shape.ts`): 0.1.2 deletes a file with any other. */
const VERSION = 1;
/** Who wrote longer ago than this no longer waits. */
export const WAITS_MS = 30 * 86_400_000;
export const LIMITS = {
	/** The newest messages kept; what goes is only the copy. */
	messages: 200_000,
	files: 300 * 1024 * 1024,
	file: 100 * 1024 * 1024,
};
const SHAPE = `
create table alias (lid text primary key, pn text not null) without rowid;
create table person (jid text primary key, name text not null default '', notify text not null default '') without rowid;
create table chat (
	jid text primary key, name text not null default '', unread int not null default 0, archived int not null default 0,
	pinned int not null default 0, muted int not null default 0, at int not null default 0,
	fades int not null default 0, closed int not null default 0
) without rowid;
create table msg (
	n integer primary key, chat text not null, id text not null, mine int not null, sender text not null, at int not null,
	kind text not null, text text not null, fold text not null, file text, quote text, status int not null,
	edited int not null default 0, raw blob, unique (chat, id)
);
create index msg_at on msg (chat, at, n);
create index msg_age on msg (at);
create table reaction (
	chat text not null, id text not null, sender text not null, emoji text not null, primary key (chat, id, sender)
) without rowid;
`;

const ROWS = "from chat c left join wait w on w.jid = c.jid";
/**
 * Whom somebody waits for, by rules one can say. Always something not read: neither here (`settled`: the person looked at
 * the chat in Pi, or put it aside) nor in the phone. A person: the last word is theirs, and they aren't muted. A group: it
 * named the person, muted or not, and they said nothing there since. Never an archived one.
 */
const WAITS = `(c.archived = 0 and c.unread <> 0 and iif(c.jid like '%@g.us',
	w.named > max(w.settled, ?2) and not exists (select 1 from msg m where m.chat = c.jid and m.at >= w.named and m.mine = 1),
	c.muted < ?1 and c.at > max(coalesce(w.settled, 0), ?2) and coalesce((select m.mine from msg m where m.chat = c.jid and m.kind <> 'deleted' order by m.at desc, m.n desc limit 1), 1) = 0))`;
/** Not read in the phone, and nothing came since the person looked at it here. */
const LOOKED = "(c.unread <> 0 and c.at <= coalesce(w.settled, 0))";
/** Where it stands in a list: a group, where the first one not read put it, or the last that named the person. */
const STANDS = "iif(c.unread <> 0 and w.since > 0 and c.jid like '%@g.us', max(w.since, w.named), c.at)";
const COLUMNS = `select c.*, since, naming, ${WAITS} as waits, ${STANDS} as stands, ${LOOKED} as looked ${ROWS}`;

export const isGroup = (jid: string): boolean => jid.endsWith("@g.us");
const isLid = (jid: string): boolean => jid.endsWith("@lid");
/** Chats of people and groups: no statuses, channels or lists. */
export const isChat = (jid: string): boolean => /@(s\.whatsapp\.net|lid|g\.us)$/.test(jid) && !jid.startsWith("0@");
/** Without accents or case: how words are looked for. */
export const fold = (text: string): string =>
	text
		.normalize("NFD")
		.replace(/\p{Mn}/gu, "")
		.toLowerCase();

export type Message = Said & {
	readonly chat: string;
	readonly id: string;
	readonly mine: boolean;
	readonly sender: string;
	readonly at: number;
	readonly status: number;
	readonly raw: Uint8Array | null;
	/** It names the person, or answers something of theirs. */
	readonly named?: boolean;
};
type Row = Record<string, string | number | null>;
/** How far back what was said says what a message is about. */
const NEAR_MS = 60 * 60_000;
/** Those whose words are of whoever sent them. */
const WORDS: ReadonlySet<Kind> = new Set(["text", "image", "video", "document", "poll"]);

export class Copy {
	readonly db: DatabaseSync;
	readonly #files: string;
	readonly #path: string;
	readonly #alias = new Map<string, string>();
	/** The person's own name there, once it is known. */
	me = "";
	/** Whether what 0.2.0 adds is in the disk, and not only in memory. */
	readonly whole: boolean;

	constructor(folder: string, id: string, heard: (error: unknown) => void = () => undefined) {
		mkdirSync(folder, { recursive: true, mode: 0o700 });
		const path = join(folder, `${id}.db`);
		this.#files = join(folder, `${id}-files`);
		mkdirSync(this.#files, { recursive: true, mode: 0o700 });
		this.#path = path;
		const open = (): DatabaseSync => {
			const db = new DatabaseSync(path);
			try {
				const version = db.prepare("pragma user_version").get()!.user_version;
				// A later one's: its keys may still be good, so nothing of it is touched.
				if (version !== 0 && version !== VERSION) throw new WhatsappError("outdated");
				db.exec("pragma journal_mode = wal; pragma synchronous = normal; pragma secure_delete = on;");
				if (version === 0) db.exec(`begin; ${SHAPE} ${KEYS_SHAPE} pragma user_version = ${VERSION}; commit;`);
				db.prepare("select count(*) from sealed").get();
				return db;
			} catch (error) {
				db.close();
				throw error;
			}
		};
		let db: DatabaseSync;
		try {
			db = open();
		} catch (error) {
			db = rescued(path, error, open);
		}
		chmodSync(path, 0o600);
		this.db = db;
		this.whole = widen(db, path, heard);
		for (const { lid, pn } of this.#all("select lid, pn from alias")) this.#alias.set(lid as string, pn as string);
		try {
			this.#mend();
		} catch (error) {
			heard(error);
		}
		this.trim();
	}
	static remove(folder: string, id: string): void {
		for (const end of [".db", ".db-wal", ".db-shm", "-files"])
			rmSync(join(folder, id + end), { recursive: true, force: true });
		dropSpare(join(folder, `${id}.db`));
	}
	close(): void {
		this.db.close();
	}
	/** The keys work where they are: those put aside, older each day, are of no use. */
	settledIn(): void {
		dropSpare(this.#path);
	}
	#all(sql: string, ...values: SQLInputValue[]): Row[] {
		return this.db.prepare(sql).all(...values) as Row[];
	}
	#get(sql: string, ...values: SQLInputValue[]): Row | undefined {
		return this.db.prepare(sql).get(...values) as Row | undefined;
	}
	#run(sql: string, ...values: SQLInputValue[]): number {
		return Number(this.db.prepare(sql).run(...values).changes);
	}
	together<T>(fn: () => T): T {
		this.db.exec("begin immediate");
		try {
			const done = fn();
			this.db.exec("commit");
			return done;
		} catch (error) {
			this.db.exec("rollback");
			throw error;
		}
	}
	trim(): void {
		const last = this.#get("select at from msg order by at desc limit 1 offset ?", LIMITS.messages);
		if (last === undefined) return;
		this.#run("delete from msg where at <= ?", last.at!);
		this.#run(
			"delete from reaction where not exists (select 1 from msg where msg.chat = reaction.chat and msg.id = reaction.id)",
		);
	}
	/** Everything but the keys. */
	empty(): void {
		this.together(() => {
			for (const table of ["alias", "person", "chat", "msg", "reaction", "wait", "mark"])
				this.db.exec(`delete from ${table}`);
		});
		this.#alias.clear();
		for (const name of readdirSync(this.#files)) rmSync(join(this.#files, name), { force: true });
	}

	// Who. WhatsApp names a person by their phone or by a number of its own (`@lid`): here, by the phone once known.

	is(jid: string | null | undefined): string {
		const plain = jidNormalizedUser(jid ?? undefined);
		return this.#alias.get(plain) ?? plain;
	}
	same(one: string | null | undefined, other: string | null | undefined): void {
		const [a, b] = [jidNormalizedUser(one ?? undefined), jidNormalizedUser(other ?? undefined)];
		const lid = isLid(a) ? a : isLid(b) ? b : "";
		const pn = a.endsWith("@s.whatsapp.net") ? a : b.endsWith("@s.whatsapp.net") ? b : "";
		if (lid === "" || pn === "" || this.#alias.get(lid) === pn) return;
		this.#alias.set(lid, pn);
		this.#run("insert or replace into alias (lid, pn) values (?, ?)", lid, pn);
		const old = this.#get("select * from chat where jid = ?", lid);
		if (old !== undefined) {
			this.touch(pn, {});
			this.#run(
				"update chat set name = iif(name = '', ?, name), unread = max(unread, ?), at = max(at, ?), archived = min(archived, ?), pinned = max(pinned, ?), muted = max(muted, ?), fades = max(fades, ?) where jid = ?",
				...[old.name!, old.unread!, old.at!, old.archived!, old.pinned!, old.muted!, old.fades!, pn],
			);
			this.#run("delete from chat where jid = ?", lid);
			const waited = this.#get("select settled from wait where jid = ?", lid);
			if (waited !== undefined) this.settle(pn, waited.settled as number);
			this.#run("delete from wait where jid = ?", lid);
		}
		for (const table of ["msg", "reaction"]) {
			this.#run(`update or ignore ${table} set chat = ? where chat = ?`, pn, lid);
			this.#run(`delete from ${table} where chat = ?`, lid);
			this.#run(`update or ignore ${table} set sender = ? where sender = ?`, pn, lid);
		}
		if (old !== undefined) this.#mind(pn);
		const known = this.#get("select name, notify from person where jid = ?", lid);
		if (known !== undefined) this.person(pn, { name: known.name as string, notify: known.notify as string });
		this.#run("delete from person where jid = ?", lid);
	}
	person(jid: string, { name = "", notify = "" }: { name?: string | undefined; notify?: string | undefined }): void {
		if (jid === "" || (name === "" && notify === "")) return;
		this.#run(
			"insert into person (jid, name, notify) values (?, ?, ?) on conflict (jid) do update set name = iif(excluded.name = '', name, excluded.name), notify = iif(excluded.notify = '', notify, excluded.notify)",
			...[this.is(jid), name.slice(0, 200), notify.slice(0, 200)],
		);
	}
	nameOf(jid: string): string {
		const who = this.is(jid);
		if (isGroup(who)) return (this.#get("select name from chat where jid = ?", who)?.name as string) || "Grupo";
		const row = this.#get("select name, notify from person where jid = ?", who);
		const chat = row?.name
			? ""
			: ((this.#get("select name from chat where jid = ?", who)?.name as string | undefined) ?? "");
		return (row?.name as string) || chat || (row?.notify as string) || phoneOf(who) || "…";
	}

	// Writing.

	/** Makes the chat if there is none, and changes what is given. */
	touch(
		jid: string,
		part: {
			readonly [name in "name" | "unread" | "archived" | "pinned" | "muted" | "at" | "fades" | "closed"]?:
				| string
				| number
				| undefined;
		},
	): void {
		const chat = this.is(jid);
		if (!isChat(chat)) return;
		this.#run("insert or ignore into chat (jid) values (?)", chat);
		// Marked by hand as not read: what was looked at before asks for it again.
		if (part.unread !== undefined && Number(part.unread) < 0 && this.unread(chat) >= 0) this.settle(chat, 0);
		for (const [name, value] of Object.entries(part))
			if (value !== undefined) this.#run(`update chat set ${name} = ? where jid = ?`, value, chat);
		if (part.unread !== undefined) this.#mind(chat);
	}
	more(jid: string, unread: number): void {
		this.touch(jid, {});
		this.#run("update chat set unread = max(unread, 0) + ? where jid = ?", unread, this.is(jid));
		this.#mind(this.is(jid));
	}
	unread(jid: string): number {
		return (this.#get("select unread from chat where jid = ?", this.is(jid))?.unread as number | undefined) ?? 0;
	}
	/** Whether it was new here. One already here is written over only by its own words, late to be read. */
	put({ chat, id, mine, sender, at, kind, text, file, quote, status, raw, named }: Message): boolean {
		const where = this.is(chat);
		const before = this.#get("select kind, status from msg where chat = ? and id = ?", where, id);
		if (before !== undefined) {
			if (mine && status > (before.status as number)) this.status(where, id, status);
			if (before.kind !== "waiting" || kind === "waiting") return false;
		}
		this.touch(where, {});
		this.#run(
			"insert into msg (chat, id, mine, sender, at, kind, text, fold, file, quote, status, raw) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict (chat, id) do update set kind = excluded.kind, text = excluded.text, fold = excluded.fold, file = excluded.file, quote = excluded.quote, raw = excluded.raw",
			...[where, id, mine ? 1 : 0, this.is(sender), at, kind, text, fold(`${text} ${file?.name ?? ""}`)],
			...[file === undefined ? null : JSON.stringify(file), quote === undefined ? null : JSON.stringify(quote)],
			...[status, raw],
		);
		this.#run("update chat set at = max(at, ?) where jid = ?", at, where);
		if (named === true) this.name(where, id, at);
		return before === undefined;
	}
	status(chat: string, id: string, status: number): void {
		this.#run(
			"update msg set status = max(status, ?) where chat = ? and id = ? and mine = 1",
			status,
			this.is(chat),
			id,
		);
	}
	failed(chat: string, id: string): void {
		this.#run("update msg set status = 0 where chat = ? and id = ? and mine = 1 and status < 2", this.is(chat), id);
	}
	/** Only who wrote it may change it: `sender` is who asks. */
	edit(chat: string, id: string, sender: string, said: Said): void {
		this.#run(
			"update msg set text = ?, fold = ?, edited = 1 where chat = ? and id = ? and sender = ? and kind <> 'deleted'",
			...[said.text, fold(said.text), this.is(chat), id, this.is(sender)],
		);
	}
	/** Taken back for everyone: neither its words nor its file stay here. */
	revoke(chat: string, id: string): void {
		const where = this.is(chat);
		this.#run(
			"update msg set kind = 'deleted', text = '', fold = '', file = null, quote = null, raw = null where chat = ? and id = ?",
			...[where, id],
		);
		this.#run("delete from reaction where chat = ? and id = ?", where, id);
		this.#run("update wait set named = 0, naming = '' where jid = ? and naming = ?", where, id);
		rmSync(this.path(where, id), { force: true });
	}
	/** Deleted by the person in their phone. */
	erase(chat: string, id?: string): void {
		const where = this.is(chat);
		for (const row of this.#all(
			"select id from msg where chat = ? and file is not null and (? is null or id = ?)",
			where,
			id ?? null,
			id ?? null,
		))
			rmSync(this.path(where, row.id as string), { force: true });
		for (const table of ["msg", "reaction"])
			if (id === undefined) this.#run(`delete from ${table} where chat = ?`, where);
			else this.#run(`delete from ${table} where chat = ? and id = ?`, where, id);
	}
	drop(chat: string): void {
		this.erase(chat);
		this.#run("delete from chat where jid = ?", this.is(chat));
		this.#run("delete from wait where jid = ?", this.is(chat));
	}
	react(chat: string, id: string, sender: string, emoji: string): void {
		const [where, who] = [this.is(chat), this.is(sender)];
		if (emoji === "") this.#run("delete from reaction where chat = ? and id = ? and sender = ?", where, id, who);
		else
			this.#run(
				"insert or replace into reaction (chat, id, sender, emoji) values (?, ?, ?, ?)",
				...[where, id, who, emoji.slice(0, 32)],
			);
	}

	// Who waits for the person (`WAITS`), and since when there is something not read.

	#mind(chat: string): void {
		const row = this.#get(
			"select unread, chat.at, coalesce(wait.since, 0) as since from chat left join wait on wait.jid = chat.jid where chat.jid = ?",
			chat,
		);
		if (row === undefined) return;
		const unread = row.unread as number;
		// It stays where the first one put it, however many come after.
		if (unread !== 0 && row.since !== 0) return;
		const since = unread === 0 ? 0 : unread < 0 ? (row.at as number) : this.#since(chat, unread);
		if (since !== row.since)
			this.#run(
				"insert into wait (jid, since) values (?, ?) on conflict (jid) do update set since = excluded.since",
				...[chat, since],
			);
	}
	#since(chat: string, unread: number): number {
		return (this.#get(
			"select min(at) as at from (select at from msg where chat = ? and mine = 0 order by at desc, n desc limit ?)",
			...[chat, unread],
		)?.at ?? 0) as number;
	}
	/** What 0.1.2 left, or left behind while it was back: it knows nothing of `wait`. */
	#mend(): void {
		const off = this.#all(
			"select chat.jid, unread, chat.at, coalesce(since, 0) as since from chat left join wait on wait.jid = chat.jid where unread <> 0 or since <> 0",
		)
			.map(({ jid, unread, at, since }) => {
				const now = unread === 0 ? 0 : (unread as number) < 0 ? at! : this.#since(jid as string, unread as number);
				return { jid: jid!, now, since };
			})
			.filter(({ now, since }) => now !== since);
		if (off.length === 0) return;
		this.together(() => {
			for (const { jid, now } of off)
				this.#run(
					"insert into wait (jid, since) values (?, ?) on conflict (jid) do update set since = excluded.since",
					...[jid, now],
				);
		});
	}
	/** `id` named the person. */
	name(chat: string, id: string, at: number): void {
		this.#run(
			"insert into wait (jid, named, naming) values (?, ?, ?) on conflict (jid) do update set named = excluded.named, naming = excluded.naming where excluded.named >= named",
			...[this.is(chat), at, id],
		);
	}
	/** Nothing up to `at` waits any more; `0`: as if nobody had said so. */
	settle(chat: string, at: number): void {
		this.#run(
			"insert into wait (jid, settled) values (?, ?) on conflict (jid) do update set settled = iif(excluded.settled = 0, 0, max(settled, excluded.settled))",
			...[this.is(chat), at],
		);
	}
	/**
	 * After the phone hands over its past: what came already read waits for nobody, and each chat told how much of it isn't
	 * read before its messages came.
	 */
	handedOver(chats: Iterable<string>): void {
		for (const chat of new Set([...chats].map((each) => this.is(each)))) {
			this.#run(
				"insert into wait (jid, settled) select jid, at from chat where jid = ? and unread = 0 on conflict (jid) do update set settled = max(settled, excluded.settled)",
				chat,
			);
			this.#mind(chat);
		}
	}
	at(chat: string, id?: string): number {
		return ((id === undefined
			? this.#get("select at from chat where jid = ?", this.is(chat))
			: this.#get("select at from msg where chat = ? and id = ?", this.is(chat), id)
		)?.at ?? 0) as number;
	}
	/** Of groups, what isn't read and nobody looked at for a mention: from before 0.2.0, or while 0.1.2 was back. */
	unlooked(): { chat: string; raws: { id: string; at: number; raw: Uint8Array }[] }[] {
		const from = (this.#get("select value from mark where name = 'looked'")?.value ?? 0) as number;
		return this.#all("select jid, unread from chat where unread > 0 and jid like '%@g.us'")
			.map(({ jid, unread }) => ({
				chat: jid as string,
				raws: this.#all(
					"select id, at, raw from (select n, id, at, raw from msg where chat = ? and mine = 0 order by at desc, n desc limit ?) where n > ? and raw is not null",
					...[jid!, Math.min(unread as number, 200), from],
				) as unknown as { id: string; at: number; raw: Uint8Array }[],
			}))
			.filter(({ raws }) => raws.length > 0);
	}
	looked(): void {
		this.#run("insert or replace into mark (name, value) select 'looked', coalesce(max(n), 0) from msg");
	}
	waiting(): number {
		return this.#get(`select count(*) as n ${ROWS} where ${WAITS}`, ...this.#now())!.n as number;
	}
	/** The clock, twice: for who is muted, and for who waits for too long. */
	#now(): [number, number] {
		return [Date.now(), Date.now() - WAITS_MS];
	}
	rows({ view, words, people, limit, pins }: RowsAsk): { rows: Listed[]; more: boolean; found: Found[] } {
		const sought = fold(words.trim());
		const where = {
			...{
				all: "archived = 0",
				unread: `archived = 0 and unread <> 0 ${pins ? "" : "and not looked"}`,
				waits: "waits",
			},
			...{ groups: "archived = 0 and c.jid like '%@g.us'", archived: "archived = 1" },
		}[view];
		const who = people.map((phone) => `${phone.replace(/\D/g, "")}@s.whatsapp.net`);
		const some = who.length === 0 ? "" : `and c.jid in (${who.map(() => "?").join(",")})`;
		const all = this.#all(
			`select * from (${COLUMNS} where c.at > 0 ${some}) c
			where ${sought === "" ? where : "1"} order by ${pins ? "pinned > 0 desc, at desc" : "stands desc"} ${sought === "" ? "limit ?" : ""}`,
			...[...this.#now(), ...who, ...(sought === "" ? [limit + 1] : [])],
		);
		const rows = sought === "" ? all : all.filter(({ jid }) => fold(this.nameOf(jid as string)).includes(sought));
		return {
			// Among other things, what was looked at here is read; `since` still says that nobody was told.
			rows: rows
				.slice(0, limit)
				.map((row) => ({ ...this.#row(row), ...(!pins && row.looked === 1 ? { unread: 0 } : {}) })),
			more: rows.length > limit,
			found: sought.length < 2 || who.length > 0 ? [] : this.#find(sought, limit),
		};
	}

	// For the Inbox to say what needs the person (`inbox.contract.ts`).

	/**
	 * All that isn't read and came at `since` or later, newest first; `only`: that one. Nothing of a chat that is muted or
	 * archived, or was looked at here. A message is known by its own id: its chat may come to be called another way.
	 */
	#fresh(since: number, only?: { readonly chat: string; readonly id: string }): Row[] {
		const chat = only === undefined ? "" : "and m.chat = ?3";
		return this.#all(
			`select * from (
				select m.id, m.chat, m.at, m.n, m.sender, m.kind, m.text, m.quote, w.since > 0 and w.since < ?1 and w.since > coalesce(w.settled, 0) as older,
				c.unread, row_number() over (partition by m.chat order by m.at desc, m.n desc) as nth
				from msg m join chat c on c.jid = m.chat left join wait w on w.jid = c.jid
				where m.at >= ?1 and m.mine = 0 and m.at > coalesce(w.settled, 0) and c.unread <> 0 and c.archived = 0 and c.muted < ?2 ${chat}
			) where (unread < 0 or nth <= unread) ${only === undefined ? "" : "and id = ?4"} order by at desc, n desc`,
			...[since, Date.now(), ...(only === undefined ? [] : [only.chat, only.id])],
		);
	}
	/** Whether the person has that chat's as a contact, or a group: a number nobody saved is a stranger. */
	saved(chat: string): boolean {
		const where = this.is(chat);
		return isGroup(where) || Boolean(this.#get("select name from person where jid = ?", where)?.name);
	}
	unreadSince(since: number): Unread[] {
		return this.#fresh(since).map((row) => ({
			...{
				conversation: row.chat as string,
				message: row.id as string,
				at: row.at as number,
				who: row.chat as string,
			},
			...{ said: "", older: row.older === 1 },
		}));
	}
	/** As it is now; `undefined`: read, muted, archived or gone. */
	unreadOne(chat: string, id: string): Incoming | undefined {
		const [row] = this.#fresh(0, { chat: this.is(chat), id });
		if (row === undefined) return undefined;
		const [where, at] = [row.chat as string, row.at as number];
		const name = this.nameOf(row.sender as string);
		const around = [
			this.#all(
				"select text from msg where chat = ? and (at < ? or (at = ? and n < ?)) and at > ? order by at desc, n desc limit 6",
				...[where, at, at, row.n!, at - NEAR_MS],
			),
			// «Esa es la clave», said right after it.
			this.#all(
				"select text from msg where chat = ? and (at > ? or (at = ? and n > ?)) and at < ? order by at, n limit 6",
				...[where, at, at, row.n!, at + NEAR_MS],
			),
		].flat();
		// And what it answers, however long ago that was said.
		const quote = row.quote === null ? undefined : (JSON.parse(row.quote as string) as NonNullable<Said["quote"]>);
		return {
			...{ conversation: where, message: id, at, who: where, said: "", older: false, subject: "", site: "" },
			from: /^(?:\+\d|…$)/.test(name) ? "" : name,
			// A card or a place is somebody's number or address.
			text: WORDS.has(row.kind as Kind) ? this.#named(row.text as string, true) : "",
			// The person's own too: what they asked for says what the answer is.
			near: [quote?.text ?? "", ...around.map(({ text }) => text)]
				.filter((said) => said !== "")
				.join("\n")
				.slice(0, 4_000),
			...{ sure: true, proved: false, mail: false, group: isGroup(where) },
		};
	}
	row(chat: string): Listed | undefined {
		const row = this.#get(`${COLUMNS} where c.jid = ?`, ...this.#now(), this.is(chat));
		return row === undefined ? undefined : this.#row(row);
	}
	#row(row: Row): Listed {
		const waits = row.waits === 1;
		// In a group that named the person, the words that did.
		const chat = this.#chat(row, waits && row.naming ? (row.naming as string) : undefined);
		return {
			...chat,
			...{ phone: phoneOf(chat.id), archived: row.archived === 1, writes: row.closed !== 1, waits },
			...{ since: (row.since ?? 0) as number, stands: row.stands as number },
		};
	}

	// Reading.

	total(): number {
		return this.#get(
			"select count(*) as n from chat where unread <> 0 and archived = 0 and muted < ? and at > 0",
			Date.now(),
		)!.n as number;
	}
	list(view: View, words: string, limit: number): { chats: Chat[]; more: boolean; found: Found[] } {
		const where = {
			all: "archived = 0",
			unread: "archived = 0 and unread <> 0",
			groups: "archived = 0 and jid like '%@g.us'",
			archived: "archived = 1",
		}[view];
		const sought = fold(words.trim());
		const all = this.#all(
			`select * from chat where at > 0 and ${sought === "" ? where : "1"} order by pinned > 0 desc, at desc ${sought === "" ? `limit ${limit + 1}` : ""}`,
		);
		const rows = sought === "" ? all : all.filter(({ jid }) => fold(this.nameOf(jid as string)).includes(sought));
		return {
			chats: rows.slice(0, limit).map((row) => this.#chat(row)),
			more: rows.length > limit,
			found: sought.length < 2 ? [] : this.#find(sought, limit),
		};
	}
	#find(sought: string, limit: number): Found[] {
		const parts = sought.split(/\s+/);
		return this.#all(
			`select chat, id, at, sender, mine, text, file from msg where ${parts.map(() => "instr(fold, ?) > 0").join(" and ")} order by at desc limit ?`,
			...parts,
			Math.min(limit, 100),
		).map(({ chat, id, at, sender, mine, text, file }) => ({
			...{ chat: chat as string, name: this.nameOf(chat as string), id: id as string, at: at as number },
			who: mine === 1 || !isGroup(chat as string) ? "" : this.nameOf(sender as string),
			text: around(
				(text as string) || (JSON.parse((file as string) ?? "{}") as Partial<File>).name || "",
				parts[0]!,
			),
		}));
	}
	#chat(row: Row, said?: string): Chat {
		const jid = row.jid as string;
		const last =
			(said === undefined
				? undefined
				: this.#get("select sender, mine, kind, text from msg where chat = ? and id = ?", jid, said)) ??
			this.#get("select sender, mine, kind, text from msg where chat = ? order by at desc, n desc limit 1", jid);
		const group = isGroup(jid);
		return {
			...{ id: jid, name: this.nameOf(jid), group, at: row.at as number },
			who: last === undefined || last.mine === 1 || !group ? "" : this.nameOf(last.sender as string),
			mine: last?.mine === 1,
			kind: (last?.kind as Kind | undefined) ?? "text",
			text: this.#named((last?.text as string | undefined) ?? "").slice(0, 200),
			unread: row.unread as number,
			pinned: (row.pinned as number) > 0,
			muted: (row.muted as number) > Date.now(),
		};
	}
	/** `@5491100000000`, how a mention travels, as the name it stands for. */
	#named(text: string, aside = false): string {
		return text.replace(/@(\d{6,20})\b/g, (whole, digits: string) => {
			if (aside) return this.#isMe(digits) ? "@you" : "@somebody";
			for (const end of ["@s.whatsapp.net", "@lid"]) {
				const jid = this.is(digits + end);
				if (this.#get("select 1 from person where jid = ?", jid) !== undefined) return `@${this.nameOf(jid)}`;
			}
			return whole;
		});
	}
	#isMe(digits: string): boolean {
		return ["@s.whatsapp.net", "@lid"].some((end) => this.is(digits + end) === this.me);
	}
	about(jid: string): { name: string; archived: boolean; closed: boolean; fades: number } | undefined {
		const row = this.#get("select archived, closed, fades from chat where jid = ?", this.is(jid));
		if (row === undefined) return undefined;
		return {
			...{
				name: this.nameOf(jid),
				archived: row.archived === 1,
				closed: row.closed === 1,
				fades: row.fades as number,
			},
		};
	}
	items(jid: string, limit: number, reach?: string): { items: Item[]; more: boolean } {
		const chat = this.is(jid);
		const far =
			reach === undefined
				? 0
				: (this.#get(
						"select count(*) as n from msg where chat = ? and at >= (select at from msg where chat = ? and id = ?)",
						...[chat, chat, reach],
					)!.n as number) + 10;
		const many = Math.min(Math.max(limit, far), 5_000);
		const rows = this.#all("select * from msg where chat = ? order by at desc, n desc limit ?", chat, many + 1);
		const hues = new Map<string, number>();
		const reactions = new Map<string, Map<string, number>>();
		const oldest = rows.at(-1)?.at ?? 0;
		for (const { id, emoji } of this.#all(
			"select r.id, r.emoji from reaction r join msg m on m.chat = r.chat and m.id = r.id where r.chat = ? and m.at >= ?",
			...[chat, oldest],
		)) {
			const counts = reactions.get(id as string) ?? new Map<string, number>();
			counts.set(emoji as string, (counts.get(emoji as string) ?? 0) + 1);
			reactions.set(id as string, counts);
		}
		const items = rows.slice(0, many).map((row): Item => {
			const sender = row.sender as string;
			if (!hues.has(sender)) hues.set(sender, (hashOf(sender) % 6) + 1);
			const quote = row.quote === null ? undefined : (JSON.parse(row.quote as string) as NonNullable<Said["quote"]>);
			const file = row.file === null ? undefined : (JSON.parse(row.file as string) as File);
			return {
				...{ id: row.id as string, mine: row.mine === 1, at: row.at as number, kind: row.kind as Kind },
				...{
					who: row.mine === 1 ? "" : this.nameOf(sender),
					hue: hues.get(sender)!,
					text: this.#named(row.text as string),
				},
				...(file === undefined
					? {}
					: {
							file: {
								...file,
								small: file.small === "" ? "" : `data:image/jpeg;base64,${file.small}`,
								shows: shows(file.type),
							},
						}),
				...(quote === undefined
					? {}
					: {
							quote: {
								who: quote.who === "" ? "" : this.nameOf(quote.who),
								text: this.#named(quote.text),
								kind: quote.kind,
							},
						}),
				reactions: [...(reactions.get(row.id as string) ?? [])].map(([emoji, count]) => ({ emoji, count })),
				...{ status: row.status as number, edited: row.edited === 1 },
			};
		});
		return { items: items.reverse(), more: rows.length > many };
	}
	raw(chat: string, id: string): Uint8Array | undefined {
		return (
			(this.#get("select raw from msg where chat = ? and id = ?", this.is(chat), id)
				?.raw as unknown as Uint8Array | null) ?? undefined
		);
	}
	/** What Baileys asks to send again, by any of the chat's names. */
	rawOf(id: string, mine: boolean): Uint8Array | undefined {
		return (
			(this.#get("select raw from msg where id = ? and mine = ?", id, mine ? 1 : 0)
				?.raw as unknown as Uint8Array | null) ?? undefined
		);
	}
	oldest(chat: string): { id: string; at: number } | undefined {
		const row = this.#get(
			"select id, at from msg where chat = ? and raw is not null order by at, n limit 1",
			this.is(chat),
		);
		return row === undefined ? undefined : { id: row.id as string, at: row.at as number };
	}
	newest(chat: string, count: number, others = false): string[] {
		return this.#all(
			`select id from msg where chat = ? and raw is not null ${others ? "and mine = 0" : ""} order by at desc, n desc limit ?`,
			...[this.is(chat), count],
		).map(({ id }) => id as string);
	}

	// Files, brought when they are asked for.

	path(chat: string, id: string): string {
		return join(
			this.#files,
			Buffer.from(`${this.is(chat)} ${id}`)
				.toString("base64url")
				.slice(-200),
		);
	}
	file(chat: string, id: string): { path: string; size: number; name: string; type: string } | undefined {
		const row = this.#get("select file from msg where chat = ? and id = ?", this.is(chat), id);
		const path = this.path(chat, id);
		if (row === undefined || row.file === null || !existsSync(path)) return undefined;
		const { name, type } = JSON.parse(row.file as string) as File;
		return { path, size: statSync(path).size, name, type };
	}
	fileOf(chat: string, id: string): File | undefined {
		const file = this.#get("select file from msg where chat = ? and id = ?", this.is(chat), id)?.file;
		return file === null || file === undefined ? undefined : (JSON.parse(file as string) as File);
	}
	keep(from: string, chat: string, id: string): void {
		renameSync(from, this.path(chat, id));
		const files = readdirSync(this.#files)
			.map((name) => join(this.#files, name))
			.map((path) => ({ path, ...statSync(path) }))
			.map(({ path, size, mtimeMs }) => ({ path, size, mtimeMs }))
			.sort((a, b) => b.mtimeMs - a.mtimeMs);
		let kept = 0;
		for (const { path, size } of files) {
			kept += size;
			if (kept > LIMITS.files && path !== this.path(chat, id)) rmSync(path, { force: true });
		}
	}
}

export function phoneOf(jid: string): string {
	const digits = /^(\d+)@s\.whatsapp\.net$/.exec(jid)?.[1];
	return digits === undefined ? "" : `+${digits}`;
}
function hashOf(text: string): number {
	let hash = 7;
	for (const letter of text) hash = (hash * 31 + letter.codePointAt(0)!) >>> 0;
	return hash;
}
function around(text: string, word: string): string {
	const at = fold(text).indexOf(word);
	const from = Math.max(0, at - 40);
	return `${from > 0 ? "…" : ""}${text.slice(from, from + 200)}`;
}
