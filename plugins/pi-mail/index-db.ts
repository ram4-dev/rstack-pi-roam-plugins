// What is known here of each account's mail: a copy to list and search fast, in Pi's cache folder, which no backup
// takes and which can always be made again. Also the bodies and files read last, and what the person did and the mail
// server hasn't been told yet. Written in batches: the disk it was made for turns.

import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";
import { gotAt, plain } from "./addresses.ts";
import type { Own } from "./decode.ts";
import { FORM, marksOf, tracesIn, type Verdict, verdictOf } from "./sender.ts";
import { type By, judged, type Signs } from "./signs.ts";

/**
 * The file's, since 0.1.0: any other, and it is thrown away and made again, by 0.4.1 too. What came later is beside it
 * (`BESIDE`), so one can go back, and forth again, with nothing brought twice.
 */
const VERSION = 1;
/** Who wrote longer ago than this no longer waits. */
export const WAITS_MS = 30 * 86_400_000;
/** Of what was there before this was followed, only the newest needs attention. */
const LATE_MS = 7 * 86_400_000;
export const LIMITS = {
	/** The newest of the inbox, and of any other folder, brought at first. */
	inbox: 10_000,
	folder: 1_000,
	/** How many more each time the person asks for older ones. */
	older: 500,
	bodies: 50 * 1024 * 1024,
	files: 200 * 1024 * 1024,
	file: 60 * 1024 * 1024,
};

export type Person = { readonly name: string; readonly address: string };
export type Part = {
	readonly part: string;
	readonly name: string;
	readonly type: string;
	readonly size: number;
	/** Its Content-ID, for a picture the HTML shows. */
	readonly cid?: string;
	/** Shown in the body, and so not listed as a file. */
	readonly inside?: true;
};
export type Text = { readonly part: string; readonly encoding: string; readonly charset: string };
export type Shape = {
	readonly html?: Text;
	readonly plain?: Text;
	readonly parts: readonly Part[];
};
export type Folder = {
	readonly id: number;
	readonly path: string;
	readonly name: string;
	readonly role: string;
	readonly validity: string;
	readonly next: number;
	readonly modseq: string;
	/** The oldest of the unbroken run kept here; 0: none yet. */
	readonly low: number;
	/** How many to keep. */
	readonly want: number;
	/** Whether the server has older ones. */
	readonly more: number;
	readonly total: number;
	readonly synced: number;
};
/** A message as a server describes it. */
export type Seen = {
	readonly uid: number;
	readonly msgid: string;
	readonly gid: string;
	readonly thread: string;
	readonly at: number;
	readonly flags: Flags;
	readonly from: Person;
	readonly to: readonly Person[];
	readonly cc: readonly Person[];
	readonly subject: string;
	readonly labels: readonly string[];
	readonly shape: Shape;
	/** The addresses it names as where it went, the surest first. */
	readonly heard: readonly string[];
	/** Whether a person wrote it (`signs.ts`); left out: it wasn't asked. */
	readonly signs?: Signs;
};
export type Flags = { readonly seen: boolean; readonly flagged: boolean; readonly deleted: boolean };
export type Row = {
	readonly id: number;
	readonly acc: number;
	readonly folder: number;
	readonly uid: number;
	readonly place: number;
	readonly thread: string;
	readonly msgid: string;
	readonly gid: string;
	readonly at: number;
	readonly seen: number;
	readonly flagged: number;
	readonly who: string;
	readonly addr: string;
	readonly dest: string;
	readonly subject: string;
	readonly start: string;
	readonly labels: string;
	readonly shape: string;
	readonly files: number;
	/** The person's address it came to; `""`: it doesn't say. */
	readonly got: string;
};
/** What is known of a message, to compare. */
export type Known = {
	readonly id: number;
	readonly kept: number;
	readonly seen: number;
	readonly flagged: number;
	readonly deleted: number;
	readonly labels: string;
};
export const ACTS = ["move", "seen", "unseen", "flag", "unflag", "label", "unlabel"] as const;
export type Act = (typeof ACTS)[number];
export type Pending = {
	readonly id: number;
	readonly acc: number;
	readonly row: number;
	readonly folder: number;
	readonly uid: number;
	readonly validity: string;
	readonly msgid: string;
	readonly act: Act;
	/** The folder's path, or the label. */
	readonly arg: string;
	readonly due: number;
	readonly tries: number;
	/** 1: copied, and not yet taken from where it was. */
	readonly stage: number;
	readonly batch: string;
};

const SHAPE = `
create table acc (n integer primary key, id text not null unique);
create table folder (
	id integer primary key, acc int not null, path text not null, name text not null, role text not null,
	validity text not null default '', next int not null default 0, modseq text not null default '',
	low int not null default 0, want int not null default 0, more int not null default 1, total int not null default 0,
	synced int not null default 0, unique (acc, path)
);
create table msg (
	id integer primary key, acc int not null, folder int not null, uid int not null, place int not null,
	kept int not null, thread text not null, msgid text not null, gid text not null, at int not null,
	seen int not null, flagged int not null, deleted int not null, who text not null, addr text not null,
	dest text not null, subject text not null, start text not null default '', labels text not null,
	shape text not null, files int not null, heard text not null, got text not null, unique (folder, uid)
);
create index msg_place on msg (place, at desc) where deleted = 0;
create index msg_thread on msg (acc, thread);
create index msg_msgid on msg (acc, msgid);
create index msg_unread on msg (place, thread) where seen = 0 and deleted = 0;
create index msg_flagged on msg (acc, at desc) where flagged = 1 and deleted = 0;
create virtual table words using fts5 (who, addr, subject, start, content = '', contentless_delete = 1, tokenize = 'unicode61 remove_diacritics 2');
create table act (
	id integer primary key autoincrement, acc int not null, row int not null, folder int not null, uid int not null,
	validity text not null, msgid text not null, act text not null, arg text not null, due int not null,
	tries int not null default 0, stage int not null default 0, batch text not null
);
create index act_acc on act (acc, due);
create table body (msg integer primary key, html text not null, plain text not null, pictures text not null, size int not null, used int not null);
create index body_used on body (used);
create table file (msg int not null, part text not null, path text not null, size int not null, used int not null, primary key (msg, part));
create index file_used on file (used);
pragma user_version = ${VERSION};
`;

/**
 * Of the newest of the inbox, who each mail is by and whether it was only copied to the person; `sort` `""`: it isn't at
 * the server any more, and nobody will say. `calm`: up to when nothing of a conversation waits. `since`: from when on an
 * account is followed: what was read before waits for nobody.
 */
const beside = (where: "main" | "temp") => `
create table ${where}.sign (
	msg integer primary key, acc int not null, thread text not null, at int not null, sort text not null,
	reply text not null, by text not null, copied int not null
);
create index ${where}.sign_who on sign (acc, at desc) where by <> 'machine';
create table ${where}.calm (acc int not null, thread text not null, at int not null, primary key (acc, thread)) without rowid;
create table ${where}.since (acc integer primary key, at int not null);
create ${where === "temp" ? "temp" : ""} trigger ${where === "temp" ? "" : "main."}sign_gone after delete on main.msg begin
	delete from sign where msg = old.id;
end;
`;
/**
 * And of 0.5.1, beside those: how each of those mails was sent, and who to know it by; and from whom the person said that
 * nobody ever waits. 0.5.0 goes on with its own and doesn't see these.
 */
const besideToo = (where: "main" | "temp") => `
create table ${where}.trace (msg integer primary key, who text not null, traces int not null);
create table ${where}.quiet (acc int not null, who text not null, at int not null, primary key (acc, who)) without rowid;
create ${where === "temp" ? "temp" : ""} trigger ${where === "temp" ? "" : "main."}trace_gone after delete on main.msg begin
	delete from trace where msg = old.id;
end;
`;
/**
 * And of 0.5.3: from when on an account's mail may need attention, from whom the person always wants to be told, and the
 * mails they marked as not read again. What goes with an account goes with it, whichever version removes it.
 */
const besideNow = (where: "main" | "temp") => {
	const trigger = (name: string, table: string) =>
		`create ${where === "temp" ? "temp" : ""} trigger ${where === "temp" ? "" : "main."}${name} after delete on main.${table} begin`;
	return `
create table ${where}.heed (acc integer primary key, at int not null);
create table ${where}.always (acc int not null, who text not null, at int not null, primary key (acc, who)) without rowid;
create table ${where}.risen (msg integer primary key);
${trigger("risen_gone", "msg")}
	delete from risen where msg = old.id;
end;
${trigger("heed_gone", "acc")}
	delete from heed where acc = old.n;
	delete from always where acc = old.n;
end;
`;
};
/**
 * And of 0.6.3, for the Inbox to say what needs the person (`inbox.contract.ts`): whether each mail was proved to be from
 * who it says and answers another, and only its sender's own words, with what they answer apart.
 */
const besideOwn = (where: "main" | "temp") => `
create table ${where}.facts (msg integer primary key, proved int not null, answers int not null);
create table ${where}.own (msg integer primary key, text text not null, sure int not null, near text not null);
create ${where === "temp" ? "temp" : ""} trigger ${where === "temp" ? "" : "main."}own_gone after delete on main.msg begin
	delete from facts where msg = old.id;
	delete from own where msg = old.id;
end;
`;
/**
 * Why a conversation needs attention, or doesn't. `written`: the person wrote to them before; `reply`: in a thread of
 * theirs; `gmail`: Gmail marks it as important; `always`, `quiet`: the person said so of who wrote.
 */
export type Why = "written" | "reply" | "gmail" | "always" | "quiet" | "unknown" | Verdict;
export type Case = {
	readonly thread: string;
	readonly row: Row;
	readonly why: Why;
	readonly who: string;
	readonly by: By;
	/** Whatever else is said of it. */
	readonly important: boolean;
};
/** One that isn't read, for the Inbox. */
export type Fresh = Pick<Row, "id" | "thread" | "at" | "msgid" | "addr"> & {
	readonly who: string;
	readonly said: Said;
	readonly older: boolean;
};
export type Waits = {
	readonly all: ReadonlyMap<string, Row>;
	readonly whys: ReadonlyMap<string, Why>;
	/** First contacts in doubt: told apart, and in no number. */
	readonly firsts: ReadonlyMap<string, Row>;
};
const COUNTS: ReadonlySet<Why> = new Set(["always", "reply", "written", "person", "gmail"]);
/** What the person said of a sender. */
export type Said = "always" | "never" | "";
const DAMAGED = new Set([11, 26]);

/** For the tests: told each step, which may end there. */
export const probe: { step?: ((at: string, db: DatabaseSync) => void) | undefined } = {};

export class Index {
	readonly #folder: string;
	#db: DatabaseSync;
	readonly #made = new Map<string, StatementSync>();
	#depth = 0;
	/** Whether what came after 0.4.1 is in the disk, and not only in memory. */
	#whole = true;
	get whole(): boolean {
		return this.#whole;
	}

	constructor(folder: string) {
		mkdirSync(folder, { recursive: true, mode: 0o700 });
		mkdirSync(join(folder, "files"), { recursive: true, mode: 0o700 });
		this.#folder = folder;
		try {
			this.#db = this.#open();
			if (this.#db.prepare("pragma quick_check(1)").get()?.quick_check !== "ok")
				throw new Error("mail: damaged index");
		} catch (error) {
			// Another version's, or damaged by a power cut: only a copy. A disk that is full or fails for a moment isn't that.
			const code = (error as { errcode?: number }).errcode;
			if (code !== undefined && !DAMAGED.has(code & 0xff)) throw error;
			this.#wipe();
			this.#db = this.#open();
		}
		this.#widen();
	}
	/** Each version's, all of it or nothing, touching nothing that was there. With no room it is made in memory. */
	#widen(): void {
		const now = Date.now();
		this.#add(["sign", "sign_who", "calm", "since", "sign_gone"], beside, () => {
			this.#db.prepare("insert into since (acc, at) select n, ? from acc").run(now);
			this.#db
				.prepare(
					`insert into calm (acc, thread, at) select msg.acc, thread, max(at) from msg join folder on folder.id = place
					where role = 'inbox' and deleted = 0 and at > ? group by msg.acc, thread having min(seen) = 1`,
				)
				.run(now - WAITS_MS);
		});
		this.#add(["trace", "quiet", "trace_gone"], besideToo, () => undefined);
		this.#add(["heed", "always", "risen", "risen_gone", "heed_gone"], besideNow, () =>
			this.#db.prepare("insert into heed (acc, at) select n, ? from acc").run(now - LATE_MS),
		);
		this.#add(["facts", "own", "own_gone"], besideOwn, () => undefined);
	}
	#add(names: readonly string[], shape: (where: "main" | "temp") => string, fill: () => void): void {
		const there = () =>
			this.#db
				.prepare(`select count(*) n from main.sqlite_master where name in (${names.map(() => "?").join(",")})`)
				.get(...names)!.n === names.length;
		if (there()) return;
		try {
			this.#db.exec("begin immediate");
			probe.step?.("begun", this.#db);
			this.#db.exec(shape("main").replaceAll(/on main\.(msg|acc)\b/g, "on $1"));
			fill();
			probe.step?.("made", this.#db);
			this.#db.exec("commit");
			probe.step?.("done", this.#db);
		} catch {
			if (this.#db.isTransaction) this.#db.exec("rollback");
			if (there()) return;
			this.#whole = false;
			this.#db.exec(shape("temp"));
			fill();
		}
	}
	#open(): DatabaseSync {
		const db = new DatabaseSync(join(this.#folder, "index.db"));
		try {
			db.exec(
				"pragma journal_mode = wal; pragma synchronous = normal; pragma busy_timeout = 5000; pragma cache_size = -8000; pragma wal_autocheckpoint = 2000; pragma journal_size_limit = 16000000; pragma temp_store = memory;",
			);
			const version = db.prepare("pragma user_version").get()?.user_version;
			if (version === 0) db.exec(`begin; ${SHAPE} commit;`);
			else if (version !== VERSION) throw new Error("mail: another version's index");
			return db;
		} catch (error) {
			db.close();
			throw error;
		}
	}
	#wipe(): void {
		for (const end of ["", "-wal", "-shm"]) rmSync(join(this.#folder, `index.db${end}`), { force: true });
		rmSync(join(this.#folder, "files"), { recursive: true, force: true });
		mkdirSync(join(this.#folder, "files"), { recursive: true, mode: 0o700 });
	}
	close(): void {
		this.#made.clear();
		this.#db.close();
	}

	#sql(text: string): StatementSync {
		let made = this.#made.get(text);
		if (made === undefined) {
			made = this.#db.prepare(text);
			this.#made.set(text, made);
		}
		return made;
	}
	#all<T>(text: string, ...values: SQLInputValue[]): T[] {
		return this.#sql(text).all(...values) as T[];
	}
	#get<T>(text: string, ...values: SQLInputValue[]): T | undefined {
		return this.#sql(text).get(...values) as T | undefined;
	}
	#run(text: string, ...values: SQLInputValue[]) {
		const statement = this.#sql(text);
		// The full-text index leaves a last row number that no plain number holds.
		statement.setReadBigInts(true);
		const { changes, lastInsertRowid } = statement.run(...values);
		return { changes: Number(changes), lastInsertRowid: Number(lastInsertRowid) };
	}
	/** All of `fn` in one write, or none. */
	batch<T>(fn: () => T): T {
		if (this.#depth > 0) return fn();
		this.#db.exec("begin immediate");
		this.#depth += 1;
		try {
			const answer = fn();
			this.#db.exec("commit");
			return answer;
		} catch (error) {
			this.#db.exec("rollback");
			throw error;
		} finally {
			this.#depth -= 1;
		}
	}

	// Accounts and folders.

	account(id: string): number {
		const found = this.#get<{ n: number }>("select n from acc where id = ?", id);
		if (found !== undefined) {
			// Added while 0.4.1 was back.
			this.#run("insert or ignore into since (acc, at) values (?, ?)", found.n, Date.now());
			this.#run("insert or ignore into heed (acc, at) values (?, ?)", found.n, Date.now() - LATE_MS);
			return found.n;
		}
		const made = this.#run("insert into acc (id) values (?)", id).lastInsertRowid;
		this.#run("insert or replace into since (acc, at) values (?, ?)", made, Date.now());
		this.#run("insert or replace into heed (acc, at) values (?, ?)", made, Date.now() - LATE_MS);
		return made;
	}
	readonly #own = new Map<number, readonly string[]>();
	/** The person's addresses in this account: which one each mail came to is told by them. */
	own(acc: number, addresses: readonly string[]): void {
		this.#own.set(acc, addresses);
		this.batch(() => {
			for (const { id, heard, got } of this.#all<{ id: number; heard: string; got: string }>(
				"select id, heard, got from msg where acc = ?",
				acc,
			)) {
				const now = gotAt(JSON.parse(heard) as string[], addresses);
				if (now !== got) this.#run("update msg set got = ? where id = ?", now, id);
			}
			for (const { id, addr, dest, sort, reply, traces } of this.#all<Row & Signs & { traces: number | null }>(
				"select msg.id, addr, dest, sort, reply, traces from sign join msg on msg.id = sign.msg left join trace on trace.msg = sign.msg where sign.acc = ? and sort <> ''",
				acc,
			))
				this.#sign(
					id,
					{ sort, reply, ...(traces === null ? {} : { traces }) },
					addr,
					JSON.parse(dest) as [Person[], Person[]],
					addresses,
				);
		});
	}
	/** Every trace of an account but those still kept in `accounts`. */
	forgetAllBut(accounts: readonly string[]): void {
		for (const { n, id } of this.#all<{ n: number; id: string }>("select n, id from acc"))
			if (!accounts.includes(id)) this.forget(n);
	}
	forget(acc: number): void {
		this.batch(() => {
			for (const { id } of this.folders(acc)) this.#empty(id);
			this.#run("delete from folder where acc = ?", acc);
			this.#run("delete from act where acc = ?", acc);
			this.#run("delete from calm where acc = ?", acc);
			this.#run("delete from quiet where acc = ?", acc);
			this.#wrote.delete(acc);
			this.#run("delete from since where acc = ?", acc);
			this.#run("delete from heed where acc = ?", acc);
			this.#run("delete from always where acc = ?", acc);
			this.#run("delete from acc where n = ?", acc);
		});
		// What was deleted stays in the file's free pages until it is written over.
		this.#db.exec("vacuum; pragma wal_checkpoint(truncate);");
	}
	#empty(folder: number): void {
		for (const { id } of this.#all<{ id: number }>("select id from msg where folder = ?", folder)) this.#drop(id);
	}
	#drop(id: number): void {
		this.#run("delete from words where rowid = ?", id);
		this.#run("delete from body where msg = ?", id);
		for (const { path } of this.#all<{ path: string }>("select path from file where msg = ?", id))
			rmSync(join(this.#folder, "files", path), { force: true });
		this.#run("delete from file where msg = ?", id);
		this.#run("delete from msg where id = ?", id);
	}
	folders(acc: number): Folder[] {
		return this.#all<Folder>("select * from folder where acc = ? order by name collate nocase", acc);
	}
	folder(id: number): Folder | undefined {
		return this.#get<Folder>("select * from folder where id = ?", id);
	}
	/** The account's folders as its server lists them now. */
	setFolders(acc: number, listed: readonly { path: string; name: string; role: string }[]): void {
		this.#known = undefined;
		this.batch(() => {
			const paths = new Set(listed.map(({ path }) => path));
			for (const { id, path } of this.folders(acc))
				if (!paths.has(path)) {
					this.#empty(id);
					this.#run("delete from folder where id = ?", id);
				}
			for (const { path, name, role } of listed)
				this.#run(
					"insert into folder (acc, path, name, role, want) values (?, ?, ?, ?, ?) on conflict (acc, path) do update set name = excluded.name, role = excluded.role where name <> excluded.name or role <> excluded.role",
					...[acc, path, name, role, role === "inbox" ? LIMITS.inbox : LIMITS.folder],
				);
		});
	}
	setFolder(id: number, part: Partial<Omit<Folder, "id" | "path" | "name" | "role">>): void {
		const now = this.folder(id);
		if (now === undefined) return;
		const { validity, next, modseq, low, want, more, total, synced } = { ...now, ...part };
		this.#run(
			"update folder set validity = ?, next = ?, modseq = ?, low = ?, want = ?, more = ?, total = ?, synced = ? where id = ?",
			...[validity, next, modseq, low, want, more, total, synced, id],
		);
	}
	/** Its numbers mean nothing any more (UIDVALIDITY changed): from the start. */
	resetFolder(id: number, validity: string): void {
		this.batch(() => {
			this.#empty(id);
			this.setFolder(id, { validity, next: 0, modseq: "", low: 0, more: 1, total: 0 });
		});
	}

	// Messages.

	/**
	 * Where a row shows. Gmail's «All mail» has everything: what is in the inbox or was sent shows there and not as
	 * archived; `0`: in no list, only in its conversation.
	 */
	#placeOf(folder: number, labels: readonly string[]): number {
		return this.#roles().get(folder) === "all" && labels.some((label) => /^\\(Inbox|Sent|Draft)/i.test(label))
			? 0
			: folder;
	}
	#known: Map<number, string> | undefined;
	#roles(): Map<number, string> {
		this.#known ??= new Map(
			this.#all<{ id: number; role: string }>("select id, role from folder").map(({ id, role }) => [id, role]),
		);
		return this.#known;
	}
	/** `kept`: of the folder's unbroken run; else one a search found, on its own. */
	add(acc: number, folder: number, messages: readonly Seen[], kept: boolean): void {
		this.batch(() => {
			for (const each of messages) {
				const { uid, msgid, gid, at, flags, from, to, cc, subject, labels, shape, heard, signs } = each;
				const files = shape.parts.filter(({ inside }) => inside !== true).length;
				const known = this.#get<Row>("select * from msg where folder = ? and uid = ?", folder, uid);
				if (known !== undefined) {
					if (kept) this.#run("update msg set kept = 1 where id = ?", known.id);
					this.flags(known.id, flags, labels);
					continue;
				}
				const { lastInsertRowid } = this.#run(
					"insert into msg (acc, folder, uid, place, kept, thread, msgid, gid, at, seen, flagged, deleted, who, addr, dest, subject, labels, shape, files, heard, got) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
					...[
						acc,
						folder,
						uid,
						this.#placeOf(folder, labels),
						kept ? 1 : 0,
						this.#threadOf(acc, each),
						msgid,
						gid,
						at,
					],
					...[flags.seen ? 1 : 0, flags.flagged ? 1 : 0, flags.deleted ? 1 : 0, from.name, from.address],
					...[JSON.stringify([to, cc]), subject, JSON.stringify(labels), JSON.stringify(shape), files],
					...[JSON.stringify(heard), gotAt(heard, this.#own.get(acc) ?? [])],
				);
				this.#run(
					"insert into words (rowid, who, addr, subject, start) values (?, ?, ?, ?, '')",
					...[lastInsertRowid, from.name, from.address, subject],
				);
				if (this.#roles().get(folder) === "sent") this.#wrote.delete(acc);
				if (this.#roles().get(folder) !== "inbox" || at < Date.now() - WAITS_MS) continue;
				if (signs !== undefined)
					this.#sign(lastInsertRowid, signs, from.address, [to, cc], this.#own.get(acc) ?? []);
				// Read before the account was here: whoever wrote it was seen to somewhere else.
				if (flags.seen && at < this.#since(acc)) this.calm(acc, this.row(lastInsertRowid)!.thread, at);
			}
		});
	}
	/** Where it was answered from, when that is known here by another name. */
	#threadOf(acc: number, { thread, msgid }: Seen): string {
		return (
			this.#get<{ thread: string }>("select thread from msg where acc = ? and msgid = ? limit 1", acc, thread)
				?.thread ??
			(msgid === ""
				? undefined
				: this.#get<{ thread: string }>("select thread from msg where acc = ? and msgid = ? limit 1", acc, msgid)
						?.thread) ??
			thread
		);
	}
	/** Writes only what changed. Answers whether anything did. */
	flags(id: number, { seen, flagged, deleted }: Flags, labels: readonly string[]): boolean {
		// What the person just did here, and the server doesn't know yet, wins over what it says.
		const waits = new Set(this.#all<{ act: Act }>("select act from act where row = ?", id).map(({ act }) => act));
		const keepSeen = waits.has("seen") || waits.has("unseen");
		const keepFlag = waits.has("flag") || waits.has("unflag");
		const keepLabels = waits.has("label") || waits.has("unlabel");
		const wasSeen = this.#get<{ seen: number }>("select seen from msg where id = ?", id)?.seen === 1;
		const { changes } = this.#run(
			`update msg set seen = iif(?1, seen, ?2), flagged = iif(?3, flagged, ?4), deleted = ?5, labels = iif(?6, labels, ?7)
			where id = ?8 and (deleted <> ?5 or (not ?1 and seen <> ?2) or (not ?3 and flagged <> ?4) or (not ?6 and labels <> ?7))`,
			...[keepSeen ? 1 : 0, seen ? 1 : 0, keepFlag ? 1 : 0, flagged ? 1 : 0, deleted ? 1 : 0],
			...[keepLabels ? 1 : 0, JSON.stringify(labels), id],
		);
		if (changes > 0 && wasSeen && !seen && !keepSeen) this.#rise(id);
		if (changes > 0 && !waits.has("move")) {
			const row = this.row(id)!;
			const place = this.#placeOf(row.folder, labels);
			if (place !== row.place) this.show(id, place);
		}
		return changes > 0;
	}
	/** The numbers kept of a folder, with each one's row. */
	uids(folder: number): Map<number, Known> {
		return new Map(
			this.#all<Known & { uid: number }>(
				"select id, uid, kept, seen, flagged, deleted, labels from msg where folder = ?",
				folder,
			).map((each) => [each.uid, each]),
		);
	}
	at(folder: number, uid: number): Row | undefined {
		return this.#get<Row>("select * from msg where folder = ? and uid = ?", folder, uid);
	}
	gone(ids: readonly number[]): void {
		if (ids.length > 0)
			this.batch(() => {
				for (const id of ids) this.#drop(id);
			});
	}
	/** Those with no beginning read yet, newest first. */
	count(folder: number): number {
		return this.#get<{ n: number }>("select count(*) n from msg where folder = ? and kept = 1", folder)!.n;
	}
	startless(folder: number, newest: number): Row[] {
		return this.#all<Row>(
			"select * from (select * from msg where place = ? and deleted = 0 order by at desc limit ?) where start = ''",
			folder,
			newest,
		);
	}
	/** Whether it answers another: it says so, or there are others in its conversation. */
	answers({ id, acc, thread, subject }: Row): boolean {
		return (
			/^\s*(?:re|rv|fw|fwd|enc|res|aw|tr|sv)\s*(?:\[\d+\])?\s*:/i.test(subject) ||
			// Not asked yet: it could.
			this.#get<{ answers: number }>("select answers from facts where msg = ?", id)?.answers !== 0 ||
			this.#get("select 1 from msg where acc = ? and thread = ? and id <> ? limit 1", acc, thread, id) !== undefined
		);
	}
	setOwn(all: ReadonlyMap<number, Own>): void {
		this.batch(() => {
			for (const [id, { text, sure, near }] of all)
				if (this.row(id) !== undefined)
					this.#run(
						"insert or replace into own (msg, text, sure, near) values (?, ?, ?, ?)",
						...[id, text, sure ? 1 : 0, near],
					);
		});
	}
	setStarts(starts: ReadonlyMap<number, string>): void {
		this.batch(() => {
			for (const [id, start] of starts) {
				const row = this.row(id);
				if (row === undefined) continue;
				this.#run("update msg set start = ? where id = ?", start, id);
				this.#run("delete from words where rowid = ?", id);
				this.#run(
					"insert into words (rowid, who, addr, subject, start) values (?, ?, ?, ?, ?)",
					...[id, row.who, row.addr, row.subject, start],
				);
			}
		});
	}
	row(id: number): Row | undefined {
		return this.#get<Row>("select * from msg where id = ?", id);
	}
	thread(acc: number, thread: string): Row[] {
		return this.#all<Row>(
			"select * from msg where acc = ? and thread = ? and deleted = 0 order by at, id",
			acc,
			thread,
		);
	}

	// Who waits for the person.

	#sign(
		id: number,
		signs: Signs,
		from: string,
		dest: readonly [readonly Person[], readonly Person[]],
		own: readonly string[],
	) {
		const { by, copied, who, form } = judged(signs, from, dest, own);
		this.#run(
			`insert into sign (msg, acc, thread, at, sort, reply, by, copied)
			select id, acc, thread, at, ?2, ?3, ?4, ?5 from msg where id = ?1
			on conflict (msg) do update set by = excluded.by, copied = excluded.copied
			where by <> excluded.by or copied <> excluded.copied`,
			...[id, signs.sort, signs.reply, by, copied ? 1 : 0],
		);
		if (signs.proved !== undefined)
			this.#run(
				"insert or replace into facts (msg, proved, answers) values (?, ?, ?)",
				...[id, signs.proved ? 1 : 0, signs.answers === true ? 1 : 0],
			);
		if (signs.traces === undefined) return;
		this.#run(
			"insert into trace (msg, who, traces) values (?, ?, ?) on conflict (msg) do update set who = excluded.who, traces = excluded.traces where who <> excluded.who or traces <> excluded.traces",
			...[id, plain(who), (signs.traces & ~FORM) | (form ? FORM : 0)],
		);
	}
	#since(acc: number): number {
		return this.#get<{ at: number }>("select at from since where acc = ?", acc)?.at ?? 0;
	}
	/** Of the inbox, the newest that nobody asked about: from before 0.5.1, or brought in some other way. */
	unsigned(
		folder: number,
		limit: number,
	): { readonly id: number; readonly uid: number; readonly addr: string; readonly msgid: string }[] {
		return this.#all(
			"select id, uid, addr, msgid from msg where place = ?1 and folder = ?1 and deleted = 0 and at > ?2 and id not in (select msg from trace) order by at desc limit ?3",
			...[folder, Date.now() - WAITS_MS, limit],
		);
	}
	/** What was asked: `undefined`, it isn't there any more. */
	signed(acc: number, all: ReadonlyMap<number, Signs | undefined>): void {
		this.batch(() => {
			for (const [id, signs] of all) {
				const row = this.row(id);
				if (row === undefined) continue;
				if (signs === undefined) {
					this.#run("insert or ignore into trace (msg, who, traces) values (?, ?, 0)", id, plain(row.addr));
					this.#run(
						"insert or ignore into sign (msg, acc, thread, at, sort, reply, by, copied) select id, acc, thread, at, '', '', 'machine', 0 from msg where id = ?",
						id,
					);
				} else {
					const dest = JSON.parse(row.dest) as [Person[], Person[]];
					this.#sign(id, signs, row.addr, dest, this.#own.get(acc) ?? []);
				}
			}
		});
	}
	/** Nothing of it up to `at` waits any more; `0`: as if nobody had said so. */
	calm(acc: number, thread: string, at: number): void {
		if (at === 0) this.#run("delete from calm where acc = ? and thread = ?", acc, thread);
		else
			this.#run(
				"insert into calm (acc, thread, at) values (?, ?, ?) on conflict (acc, thread) do update set at = max(at, excluded.at)",
				...[acc, thread, at],
			);
	}
	/** Marked as not read again, here or elsewhere: as if it had just come. */
	#rise(id: number): void {
		const { acc, thread } = this.row(id)!;
		this.#run("insert or ignore into risen (msg) values (?)", id);
		this.calm(acc, thread, 0);
	}
	/** When the person last wrote there; 0: never. */
	#wroteAt(acc: number, thread: string, sent: number): number {
		return (
			this.#get<{ at: number | null }>(
				"select max(msg.at) at from msg left join sign on sign.msg = msg.id where msg.acc = ? and msg.thread = ? and deleted = 0 and (place = ? or by = 'own')",
				...[acc, thread, sent],
			)!.at ?? 0
		);
	}
	/** Everybody the person wrote to from an account, as far as its copy of what was sent goes. */
	readonly #wrote = new Map<number, ReadonlySet<string>>();
	#wroteTo(acc: number): ReadonlySet<string> {
		const kept = this.#wrote.get(acc);
		if (kept !== undefined) return kept;
		const sent = this.folders(acc).find(({ role }) => role === "sent")?.id ?? 0;
		const all = new Set<string>();
		for (const { dest } of this.#all<{ dest: string }>("select dest from msg where place = ?", sent))
			for (const { address } of (JSON.parse(dest) as Person[][]).flat()) if (address !== "") all.add(plain(address));
		this.#wrote.set(acc, all);
		return all;
	}
	/** What the person says of who writes from `who`; `""`: as of anybody. */
	tell(acc: number, who: string, said: Said): void {
		this.batch(() => {
			for (const [table, is] of [
				["always", said === "always"],
				["quiet", said === "never"],
			] as const)
				if (is)
					this.#run(`insert or ignore into ${table} (acc, who, at) values (?, ?, ?)`, acc, plain(who), Date.now());
				else this.#run(`delete from ${table} where acc = ? and who = ?`, acc, plain(who));
		});
	}
	said(acc: number, who: string): Said {
		const among = (table: string) =>
			this.#get(`select 1 from ${table} where acc = ? and who = ?`, acc, plain(who)) !== undefined;
		return among("quiet") ? "never" : among("always") ? "always" : "";
	}
	/** Whom to know a mail by: who filled in the form, or who it is from. */
	whoOf({ id, addr }: Row): string {
		return this.#get<{ who: string }>("select who from trace where msg = ?", id)?.who ?? plain(addr);
	}
	/**
	 * Each conversation of the inbox with something not read that somebody may want seen, and why it needs attention or
	 * not, by the newest that says. What nobody would is left out: a notice, a bulletin or a copy that nothing marks.
	 * `accs`: all of the person's accounts, as they may have written from another. `guess`: of what wasn't asked yet, with
	 * what there is; `from`: since when, whatever was agreed.
	 */
	cases(
		acc: number,
		inbox: readonly number[],
		accs: readonly number[] = [acc],
		{ guess = false, from }: { readonly guess?: boolean; readonly from?: number } = {},
	): readonly Case[] {
		const month = Date.now() - WAITS_MS;
		const start =
			from ?? Math.max(month, this.#get<{ at: number }>("select at from heed where acc = ?", acc)?.at ?? 0);
		const sent = this.folders(acc).find(({ role }) => role === "sent")?.id ?? 0;
		const calm = new Map(
			this.#all<{ thread: string; at: number }>("select thread, at from calm where acc = ?", acc).map(
				({ thread, at }) => [thread, at],
			),
		);
		const [quiet, always] = ["quiet", "always"].map(
			(table) =>
				new Set(this.#all<{ who: string }>(`select who from ${table} where acc = ?`, acc).map(({ who }) => who)),
		) as unknown as [ReadonlySet<string>, ReadonlySet<string>];
		const wrote = accs.map((each) => this.#wroteTo(each));
		type Unread = Pick<Row, "id" | "thread" | "at" | "labels" | "addr" | "who" | "msgid"> & {
			by: By | null;
			copied: number;
			known: string | null;
			traces: number;
		};
		const found = new Map<string, Case>();
		for (const place of inbox)
			for (const each of this.#all<Unread>(
				`select msg.id, msg.thread, msg.at, labels, addr, msg.who, msgid, by, copied, trace.who known, traces
				from msg indexed by msg_place left join sign on sign.msg = msg.id left join trace on trace.msg = msg.id
				where place = ?1 and deleted = 0 and msg.at > ?2 and seen = 0 and (msg.at > ?3 or msg.id in (select msg from risen))
				order by msg.at desc`,
				...[place, Math.min(month, start), start],
			)) {
				const { id, thread, at, by, copied, known } = each;
				const before = found.get(thread)?.why;
				// A surer one, further back in the same conversation, still counts.
				if (by === "own" || at <= (calm.get(thread) ?? 0) || (before !== undefined && COUNTS.has(before))) continue;
				const who = known ?? plain(each.addr);
				const important = /"\\\\Important"/i.test(each.labels);
				const last = this.#wroteAt(acc, thread, sent);
				// Answered after it, it was seen.
				if (at <= last) continue;
				const why = ((): Why | undefined => {
					if (quiet.has(who)) return "quiet";
					if (always.has(who)) return "always";
					if (by !== null && copied === 0) {
						if (last > 0) return "reply";
						if (by !== "list" && wrote.some((all) => all.has(who))) return "written";
						const seems = by === "person" ? this.#seems(acc, each, who, guess) : undefined;
						if (seems === "person" || (seems !== undefined && !important)) return seems;
					}
					return important ? "gmail" : undefined;
				})();
				if (why === undefined) continue;
				if (before !== undefined && !COUNTS.has(why) && (before === "doubt" || why !== "doubt")) continue;
				found.set(thread, { thread, row: this.row(id)!, why, who, by: by ?? "person", important });
			}
		this.#often = undefined;
		return [...found.values()];
	}
	/**
	 * What isn't read in `inbox` and came at `from` or later, all of it, newest first; `only`: that one, by its own name.
	 * Left out: the person's own, what was put aside, and what is still being asked about (`sign`) or read (`own`), of
	 * which `older` says that it is there.
	 */
	fresh(acc: number, inbox: readonly number[], from: number, only?: string): readonly Fresh[] {
		const month = Date.now() - WAITS_MS;
		const name = only === undefined ? "" : "and (msg.msgid = ?4 or cast(msg.id as text) = ?4)";
		return inbox
			.flatMap((place) =>
				this.#all<Omit<Fresh, "older" | "said"> & { older: number }>(
					`select msg.id, msg.thread, msg.at, msg.msgid, msg.addr, trace.who, exists (
						select 1 from msg old where old.place = msg.place and old.thread = msg.thread and old.seen = 0 and old.deleted = 0
						and (old.at < ?2 or not exists (select 1 from own mine where mine.msg = old.id)) and old.at > max(?3, coalesce(calm.at, 0))
					) older
					from msg join trace on trace.msg = msg.id join own on own.msg = msg.id left join sign on sign.msg = msg.id
					left join calm on calm.acc = msg.acc and calm.thread = msg.thread
					where place = ?1 and deleted = 0 and seen = 0 and msg.at >= ?2 and msg.at > coalesce(calm.at, 0)
					and coalesce(by, '') <> 'own' ${name}`,
					...[place, from, month, ...(only === undefined ? [] : [only])],
				),
			)
			.sort((a, b) => b.at - a.at)
			.map((each) => ({ ...each, older: each.older === 1, said: this.said(acc, each.who) }));
	}
	/** Of one of those, what the Inbox may look at. */
	ownOf(id: number): Own & { readonly proved: boolean } {
		const own = this.#get<{ text: string; sure: number; near: string }>(
			"select text, sure, near from own where msg = ?",
			id,
		);
		const proved = this.#get<{ proved: number }>("select proved from facts where msg = ?", id)?.proved === 1;
		return { text: own?.text ?? "", sure: own?.sure === 1, near: own?.near ?? "", proved };
	}
	/**
	 * Whether the person wrote to `who` from that account, or `who` has written for long: on three days at least, over two
	 * weeks or more, before `at`, and not to where what nobody wants goes. One old mail says nothing.
	 */
	known(acc: number, who: string, at: number): boolean {
		if (this.#wroteTo(acc).has(who)) return true;
		const { days, over } = this.#get<{ days: number; over: number | null }>(
			`select count(distinct at / 86400000) days, max(at) - min(at) over from msg join folder on folder.id = place
			where msg.acc = ? and lower(addr) = ? and at < ? and deleted = 0 and role not in ('junk', 'trash')`,
			...[acc, who, at],
		)!;
		return days >= 3 && (over ?? 0) >= 14 * 86_400_000;
	}
	/** How many mails, and conversations, of each who writes: only counted if somebody new did. */
	#often: ReadonlyMap<string, { readonly mails: number; readonly threads: number }> | undefined;
	#seems(
		acc: number,
		{
			who: name,
			addr,
			msgid,
			known,
			traces,
		}: Pick<Row, "who" | "addr" | "msgid"> & { known: string | null; traces: number },
		who: string,
		guess: boolean,
	): Verdict | "unknown" {
		if (known === null && !guess) return "unknown";
		const marks = marksOf({ name: known === null || (traces & FORM) === 0 ? name : "", address: who });
		if (known === null) return verdictOf(marks, tracesIn("", msgid, addr), this.#timesOf(acc, addr, marks.named));
		this.#often ??= new Map(
			this.#all<{ who: string; mails: number; threads: number }>(
				"select who, count(*) mails, count(distinct thread) threads from sign join trace on trace.msg = sign.msg where acc = ? and at > ? and by = 'person' group by who",
				...[acc, Date.now() - WAITS_MS],
			).map((each) => [each.who, each]),
		);
		const often = this.#often.get(who);
		// Somebody who insists in a conversation isn't a service that writes again and again.
		return verdictOf(marks, traces, (marks.named ? often?.threads : often?.mails) ?? 1);
	}
	// For `scripts/medir.ts`, which counts and names nobody.

	accounts(): number[] {
		return this.#all<{ n: number }>("select n from acc order by n").map(({ n }) => n);
	}
	/** Of the last month: mails whose headers weren't asked, and what was written to somebody. */
	census(acc: number): { readonly unasked: number; readonly sent: number } {
		const count = (sql: string, ...values: SQLInputValue[]) => this.#get<{ n: number }>(sql, acc, ...values)!.n;
		return {
			unasked: count(
				"select count(*) n from msg join folder on folder.id = place where msg.acc = ? and role = 'inbox' and deleted = 0 and at > ? and msg.id not in (select msg from trace)",
				Date.now() - WAITS_MS,
			),
			sent: count("select count(*) n from msg join folder on folder.id = place where msg.acc = ? and role = 'sent'"),
		};
	}
	#timesOf(acc: number, addr: string, named: boolean): number {
		return this.#get<{ n: number }>(
			`select count(${named ? "distinct sign.thread" : "*"}) n from sign join msg on msg.id = sign.msg where sign.acc = ? and sign.at > ? and by = 'person' and addr = ?`,
			...[acc, Date.now() - WAITS_MS, addr],
		)!.n;
	}
	readonly #waits = new Map<number, { readonly of: string; readonly waits: Waits }>();
	/** Those that need attention, and the first contacts in doubt. Worked out once for all who ask, until something changes. */
	waiting(acc: number, inbox: readonly number[], accs: readonly number[] = [acc]): Waits {
		const { n } = this.#get<{ n: number }>("select total_changes() n")!;
		const of = `${n} ${Math.floor(Date.now() / 60_000)} ${inbox.join()} ${accs.join()}`;
		const kept = this.#waits.get(acc);
		if (kept?.of === of) return kept.waits;
		const all = this.cases(acc, inbox, accs);
		const waits = {
			all: new Map(all.filter(({ why }) => COUNTS.has(why)).map(({ thread, row }) => [thread, row])),
			whys: new Map(all.map(({ thread, why }) => [thread, why])),
			firsts: new Map(all.filter(({ why }) => why === "doubt").map(({ thread, row }) => [thread, row])),
		};
		this.#waits.set(acc, { of, waits });
		return waits;
	}

	// What the lists show.

	unread(places: readonly number[]): number {
		let count = 0;
		for (const place of places)
			count += this.#get<{ n: number }>(
				"select count(distinct thread) n from msg where place = ? and seen = 0 and deleted = 0",
				place,
			)!.n;
		return count;
	}
	/** How the person last signed what they sent from `address`, or from any other of the account; `""`: never. */
	signedAs(acc: number, address: string): string {
		return (
			this.#get<{ who: string }>(
				"select who from msg where place = (select id from folder where acc = ?1 and role = 'sent') and deleted = 0 and who <> '' and lower(who) <> lower(addr) order by lower(addr) = lower(?2) desc, at desc limit 1",
				acc,
				address,
			)?.who ?? ""
		);
	}
	/** To whom the last thousand were, newest first: whom the person chose, never who wrote to them. */
	writtenTo(accs: readonly number[]): Person[] {
		return accs.flatMap((acc) =>
			this.#all<{ dest: string }>(
				"select dest from msg where place = (select id from folder where acc = ? and role = 'sent') and deleted = 0 order by at desc limit 1000",
				acc,
			).flatMap(({ dest }) => (JSON.parse(dest) as Person[][]).flat()),
		);
	}
	/** The addresses mail of this account came to; not those the person wrote to. */
	gotOf(acc: number): string[] {
		return this.#all<{ got: string }>(
			"select distinct got from msg where acc = ?1 and got <> '' and place not in (select id from folder where acc = ?1 and role = 'sent')",
			acc,
		).map(({ got }) => got);
	}
	/** The newest row of each conversation in `places`, newest first; reads no more than it shows. `got`: by address. */
	list(places: readonly number[], limit: number, got = ""): Row[] {
		return this.#merge(
			places.map((place) =>
				this.#db
					.prepare("select * from msg where place = ?1 and deleted = 0 and (?2 = '' or got = ?2) order by at desc")
					.iterate(place, got),
			),
			limit,
		);
	}
	/** The newest messages of `places`, one by one, oldest first. */
	recent(places: readonly number[], limit: number): Row[] {
		return this.#all<Row>(
			`select * from msg where place in (${places.map(() => "?").join(",")}) and deleted = 0 order by at desc limit ?`,
			...places,
			limit,
		).reverse();
	}
	/** The same, of what isn't read. */
	unreadRows(places: readonly number[], limit: number): Row[] {
		return this.#merge(
			places.map((place) =>
				this.#db
					.prepare("select * from msg where place = ? and seen = 0 and deleted = 0 order by at desc")
					.iterate(place),
			),
			limit,
		);
	}
	starred(accounts: readonly number[], hidden: readonly number[], limit: number): Row[] {
		return this.#merge(
			accounts.map((acc) =>
				this.#db
					.prepare("select * from msg where acc = ? and flagged = 1 and deleted = 0 order by at desc")
					.iterate(acc),
			),
			limit,
			new Set(hidden),
		);
	}
	#merge(from: readonly Iterator<unknown>[], limit: number, hidden: ReadonlySet<number> = new Set()): Row[] {
		const heads = from.map((each) => each.next());
		const taken = new Set<string>();
		const rows: Row[] = [];
		while (rows.length < limit) {
			let first = -1;
			for (const [at, head] of heads.entries())
				if (head.done !== true && (first < 0 || (head.value as Row).at > (heads[first]!.value as Row).at))
					first = at;
			if (first < 0) break;
			const row = heads[first]!.value as Row;
			heads[first] = from[first]!.next();
			const key = `${row.acc} ${row.thread}`;
			if (taken.has(key) || hidden.has(row.place)) continue;
			taken.add(key);
			rows.push(row);
		}
		for (const each of from) each.return?.();
		return rows;
	}
	/** What a list says of each conversation. */
	about(acc: number, thread: string): { count: number; unread: number; files: number; flagged: number } {
		return this.#get<{ count: number; unread: number; files: number; flagged: number }>(
			"select count(distinct iif(gid <> '', gid, iif(msgid <> '', msgid, id))) count, max(seen = 0) unread, max(files > 0) files, max(flagged) flagged from msg where acc = ? and thread = ? and deleted = 0",
			acc,
			thread,
		)!;
	}
	search(accounts: readonly number[], hidden: readonly number[], words: string, limit: number): Row[] {
		const terms = words.match(/[\p{L}\p{N}]+/gu) ?? [];
		if (terms.length === 0 || accounts.length === 0) return [];
		const marks = (some: readonly unknown[]) => some.map(() => "?").join(",");
		const found = this.#db
			.prepare(
				`select msg.* from words join msg on msg.id = words.rowid where words match ? and acc in (${marks(accounts)})
				and deleted = 0 and place not in (${marks(hidden)}) order by at desc limit ?`,
			)
			.all(terms.map((term) => `"${term}"*`).join(" "), ...accounts, ...hidden, limit * 3) as Row[];
		return this.#merge([found.values()], limit);
	}

	// What the person did.

	/** `twins`: other copies of the same messages, which show the same and are told nothing. */
	do(rows: readonly Row[], act: Act, arg: string, due: number, place?: number, twins: readonly Row[] = []): string {
		const batch = randomUUID();
		this.batch(() => {
			for (const { id, acc, folder, uid, msgid } of rows) {
				const { validity } = this.folder(folder)!;
				// Its opposite, still waiting, is no longer wanted: what was done last is what counts.
				const opposite = {
					seen: "unseen",
					unseen: "seen",
					flag: "unflag",
					unflag: "flag",
					label: "unlabel",
					unlabel: "label",
					move: "move",
				}[act];
				this.#run(
					"delete from act where row = ? and act = ? and stage = 0 and (arg = ? or act = 'move')",
					...[id, opposite, arg],
				);
				this.#run(
					"insert into act (acc, row, folder, uid, validity, msgid, act, arg, due, batch) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
					...[acc, id, folder, uid, validity, msgid, act, arg, due, batch],
				);
				this.#show(id, act, arg, place);
			}
			for (const { id } of twins) this.#show(id, act, arg, act === "move" ? 0 : undefined);
		});
		return batch;
	}
	#show(id: number, act: Act, arg: string, place: number | undefined): void {
		if (act === "seen" || act === "unseen") {
			this.#run("update msg set seen = ? where id = ?", act === "seen" ? 1 : 0, id);
			if (act === "unseen") this.#rise(id);
		} else if (act === "flag" || act === "unflag")
			this.#run("update msg set flagged = ? where id = ?", act === "flag" ? 1 : 0, id);
		else if (act === "move") {
			if (place !== undefined) this.#run("update msg set place = ? where id = ?", place, id);
		} else {
			const labels = new Set(JSON.parse(this.row(id)?.labels ?? "[]") as string[]);
			if (act === "label") labels.add(arg);
			else labels.delete(arg);
			this.#run("update msg set labels = ? where id = ?", JSON.stringify([...labels]), id);
		}
	}
	show(id: number, place: number): void {
		this.#run("update msg set place = ? where id = ?", place, id);
	}
	/** A conversation shows again where it is, but for what still waits to move. */
	#restore(acc: number, thread: string): void {
		for (const { id, folder, labels } of this.#all<Row>(
			"select * from msg where acc = ? and thread = ?",
			acc,
			thread,
		))
			if (this.#get("select 1 from act where row = ? and act = 'move'", id) === undefined)
				this.show(id, this.#placeOf(folder, JSON.parse(labels) as string[]));
	}
	/** Takes back what the server hasn't been told. `false`: too late for some. */
	undo(acc: number, batch: string, thread: string): boolean {
		return this.batch(() => {
			const waiting = this.#all<Pending>("select * from act where batch = ? and acc = ?", batch, acc);
			if (waiting.length === 0 || waiting.some(({ stage, tries }) => stage > 0 || tries > 0)) return false;
			this.#run("delete from act where batch = ? and acc = ?", batch, acc);
			this.#restore(acc, thread);
			return true;
		});
	}
	pending(acc: number, now: number): Pending | undefined {
		return this.#get<Pending>("select * from act where acc = ? and due <= ? order by id limit 1", acc, now);
	}
	nextDue(acc: number): number | undefined {
		return this.#get<{ due: number | null }>("select min(due) due from act where acc = ?", acc)?.due ?? undefined;
	}
	isPending(id: number): boolean {
		return this.#get("select 1 from act where id = ?", id) !== undefined;
	}
	tried(id: number, part: Partial<Pick<Pending, "tries" | "stage" | "due" | "uid" | "validity" | "row">>): void {
		const now = this.#get<Pending>("select * from act where id = ?", id);
		if (now === undefined) return;
		const { tries, stage, due, uid, validity, row } = { ...now, ...part };
		this.#run(
			"update act set tries = ?, stage = ?, due = ?, uid = ?, validity = ?, row = ? where id = ?",
			...[tries, stage, due, uid, validity, row, id],
		);
	}
	/** Done, or given up (`back`: the row shows again where it is). */
	settle(id: number, back = false): void {
		this.batch(() => {
			const act = this.#get<Pending>("select * from act where id = ?", id);
			this.#run("delete from act where id = ?", id);
			const row = back && act !== undefined ? this.row(act.row) : undefined;
			if (row !== undefined) this.#restore(row.acc, row.thread);
		});
	}
	/** A message that is now `uid` of `folder`. */
	moved(id: number, folder: number, uid: number): void {
		this.batch(() => {
			const there = this.at(folder, uid);
			if (there !== undefined && there.id !== id) this.#drop(there.id);
			const { low } = this.folder(folder)!;
			this.#run(
				"update msg set folder = ?, uid = ?, place = ?, kept = ? where id = ?",
				...[folder, uid, folder, low > 0 && uid >= low ? 1 : 0, id],
			);
		});
	}
	/** The same message found again under another number. */
	renumbered(folder: number, msgid: string): Row | undefined {
		return this.#get<Row>("select * from msg where folder = ? and msgid = ? limit 1", folder, msgid);
	}

	// Bodies and files, the ones not used longest going first.

	body(msg: number): { readonly html: string; readonly plain: string; readonly pictures: string } | undefined {
		const found = this.#get<{ html: string; plain: string; pictures: string; used: number }>(
			"select html, plain, pictures, used from body where msg = ?",
			msg,
		);
		// Noted once an hour: reading is no reason to write each time.
		if (found !== undefined && Date.now() - found.used > 3_600_000)
			this.#run("update body set used = ? where msg = ?", Date.now(), msg);
		return found;
	}
	setBody(msg: number, html: string, plain: string, pictures: string): void {
		this.batch(() => {
			this.#run(
				"insert or replace into body (msg, html, plain, pictures, size, used) values (?, ?, ?, ?, ?, ?)",
				...[msg, html, plain, pictures, html.length + plain.length + pictures.length, Date.now()],
			);
			for (const { msg: old } of this.#over<{ msg: number }>("body", LIMITS.bodies))
				if (old !== msg) this.#run("delete from body where msg = ?", old);
		});
	}
	#over<T>(table: "body" | "file", limit: number): (T & { size: number })[] {
		let over = this.#get<{ n: number | null }>(`select sum(size) n from ${table}`)!.n ?? 0;
		if (over <= limit) return [];
		return this.#all<T & { size: number }>(`select * from ${table} order by used`).filter(({ size }) => {
			const goes = over > limit;
			over -= goes ? size : 0;
			return goes;
		});
	}
	/** Where a file is kept: by a name of ours, never by the mail's. */
	file(msg: number, part: string): { readonly path: string; readonly size: number } | undefined {
		const found = this.#get<{ path: string; size: number }>(
			"select path, size from file where msg = ? and part = ?",
			msg,
			part,
		);
		if (found === undefined) return undefined;
		const path = join(this.#folder, "files", found.path);
		return existsSync(path) && statSync(path).size === found.size ? { path, size: found.size } : undefined;
	}
	newFile(): { readonly name: string; readonly path: string } {
		const name = randomUUID();
		return { name, path: join(this.#folder, "files", name) };
	}
	setFile(msg: number, part: string, name: string, size: number): void {
		const gone = this.batch(() => {
			this.#run(
				"insert or replace into file (msg, part, path, size, used) values (?, ?, ?, ?, ?)",
				msg,
				part,
				name,
				size,
				Date.now(),
			);
			const old = this.#over<{ msg: number; part: string; path: string }>("file", LIMITS.files).filter(
				({ path }) => path !== name,
			);
			for (const each of old) this.#run("delete from file where msg = ? and part = ?", each.msg, each.part);
			return old;
		});
		for (const { path } of gone) rmSync(join(this.#folder, "files", path), { force: true });
	}
	/** Files a cut left with no row. */
	sweepFiles(): void {
		const known = new Set(this.#all<{ path: string }>("select path from file").map(({ path }) => path));
		for (const name of readdirSync(join(this.#folder, "files")))
			if (!known.has(name)) rmSync(join(this.#folder, "files", name), { force: true });
	}
}
