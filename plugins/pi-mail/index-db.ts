// What is known here of each account's mail: a copy to list and search fast, in Pi's cache folder, which no backup
// takes and which can always be made again. Also the bodies and files read last, and what the person did and the mail
// server hasn't been told yet. Written in batches: the disk it was made for turns.

import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";
import { gotAt, sameAddress } from "./addresses.ts";
import { type By, judged, type Signs } from "./signs.ts";

/**
 * The file's, since 0.1.0: any other, and it is thrown away and made again, by 0.4.1 too. What came later is beside it
 * (`BESIDE`), so one can go back, and forth again, with nothing brought twice.
 */
const VERSION = 1;
/** Who wrote longer ago than this no longer waits. */
export const WAITS_MS = 30 * 86_400_000;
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
	/** All of it or nothing, touching nothing that was there. With no room it is made in memory, and tried again. */
	#widen(): void {
		const there = () =>
			this.#db
				.prepare(
					"select count(*) n from main.sqlite_master where name in ('sign', 'sign_who', 'calm', 'since', 'sign_gone')",
				)
				.get()!.n === 5;
		if (there()) return;
		const now = Date.now();
		const fill = () => {
			this.#db.prepare("insert into since (acc, at) select n, ? from acc").run(now);
			this.#db
				.prepare(
					`insert into calm (acc, thread, at) select msg.acc, thread, max(at) from msg join folder on folder.id = place
					where role = 'inbox' and deleted = 0 and at > ? group by msg.acc, thread having min(seen) = 1`,
				)
				.run(now - WAITS_MS);
		};
		try {
			this.#db.exec("begin immediate");
			probe.step?.("begun", this.#db);
			this.#db.exec(beside("main").replaceAll("on main.msg", "on msg"));
			fill();
			probe.step?.("made", this.#db);
			this.#db.exec("commit");
			probe.step?.("done", this.#db);
		} catch {
			if (this.#db.isTransaction) this.#db.exec("rollback");
			if (there()) return;
			this.#whole = false;
			this.#db.exec(beside("temp"));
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
			return found.n;
		}
		const made = this.#run("insert into acc (id) values (?)", id).lastInsertRowid;
		this.#run("insert or replace into since (acc, at) values (?, ?)", made, Date.now());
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
			for (const { id, addr, dest, sort, reply } of this.#all<Row & Signs>(
				"select msg.id, addr, dest, sort, reply from sign join msg on msg.id = sign.msg where sign.acc = ? and sort <> ''",
				acc,
			))
				this.#sign(id, { sort, reply }, addr, JSON.parse(dest) as [Person[], Person[]], addresses);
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
			this.#run("delete from since where acc = ?", acc);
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
		const { changes } = this.#run(
			`update msg set seen = iif(?1, seen, ?2), flagged = iif(?3, flagged, ?4), deleted = ?5, labels = iif(?6, labels, ?7)
			where id = ?8 and (deleted <> ?5 or (not ?1 and seen <> ?2) or (not ?3 and flagged <> ?4) or (not ?6 and labels <> ?7))`,
			...[keepSeen ? 1 : 0, seen ? 1 : 0, keepFlag ? 1 : 0, flagged ? 1 : 0, deleted ? 1 : 0],
			...[keepLabels ? 1 : 0, JSON.stringify(labels), id],
		);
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
		const { by, copied } = judged(signs, from, dest, own);
		this.#run(
			`insert into sign (msg, acc, thread, at, sort, reply, by, copied)
			select id, acc, thread, at, ?2, ?3, ?4, ?5 from msg where id = ?1
			on conflict (msg) do update set by = excluded.by, copied = excluded.copied
			where by <> excluded.by or copied <> excluded.copied`,
			...[id, signs.sort, signs.reply, by, copied ? 1 : 0],
		);
	}
	#since(acc: number): number {
		return this.#get<{ at: number }>("select at from since where acc = ?", acc)?.at ?? 0;
	}
	/** Of the inbox, the newest that nobody asked about: from before 0.5.0, or brought in some other way. */
	unsigned(folder: number, limit: number): { readonly id: number; readonly uid: number; readonly addr: string }[] {
		return this.#all(
			"select id, uid, addr from msg where place = ?1 and folder = ?1 and deleted = 0 and at > ?2 and id not in (select msg from sign) order by at desc limit ?3",
			...[folder, Date.now() - WAITS_MS, limit],
		);
	}
	/** What was asked: `undefined`, it isn't there any more. */
	signed(acc: number, all: ReadonlyMap<number, Signs | undefined>): void {
		this.batch(() => {
			for (const [id, signs] of all) {
				const row = this.row(id);
				if (row === undefined) continue;
				if (signs === undefined)
					this.#run(
						"insert or ignore into sign (msg, acc, thread, at, sort, reply, by, copied) select id, acc, thread, at, '', '', 'machine', 0 from msg where id = ?",
						id,
					);
				else {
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
	/** Whether the person wrote there after `at`, wherever it was put away; a draft isn't said yet. */
	#answered(acc: number, thread: string, at: number): boolean {
		const own = this.#own.get(acc) ?? [];
		const roles = this.#roles();
		return this.#all<Pick<Row, "folder" | "addr" | "labels"> & { by: By | null }>(
			"select folder, addr, labels, by from msg left join sign on sign.msg = msg.id where msg.acc = ? and msg.thread = ? and deleted = 0 and msg.at >= ?",
			...[acc, thread, at],
		).some(({ folder, addr, labels, by }) => {
			const role = roles.get(folder) ?? "";
			if (role === "sent") return true;
			if (role === "all") return labels.includes('\\\\Sent"');
			if (["drafts", "trash", "junk"].includes(role)) return false;
			return by === null ? own.some((each) => sameAddress(each, addr)) : by === "own";
		});
	}
	readonly #waits = new Map<number, { readonly of: string; readonly all: ReadonlyMap<string, Row> }>();
	/**
	 * The conversations that wait for the person, each by the mail that does: the newest that a person wrote to them, in
	 * the inbox, with nothing of theirs after it. One of a list waits only where the person had written before. Worked
	 * out once for all who ask, until something changes.
	 */
	waiting(acc: number, inbox: readonly number[]): ReadonlyMap<string, Row> {
		const { n } = this.#get<{ n: number }>("select total_changes() n")!;
		const of = `${n} ${Math.floor(Date.now() / 60_000)} ${inbox.join()}`;
		const kept = this.#waits.get(acc);
		if (kept?.of === of) return kept.all;
		// Few of the many: first by numbers alone, and only what is left is read whole.
		const sent = this.folders(acc).find(({ role }) => role === "sent")?.id ?? 0;
		const answers = new Map(
			this.#all<{ thread: string; at: number }>(
				"select thread, max(at) at from msg indexed by msg_place where place = ? and deleted = 0 group by thread",
				sent,
			).map(({ thread, at }) => [thread, at]),
		);
		const calm = new Map(
			this.#all<{ thread: string; at: number }>("select thread, at from calm where acc = ?", acc).map(
				({ thread, at }) => [thread, at],
			),
		);
		const signed = this.#all<{ msg: number; thread: string; at: number; by: By; copied: number }>(
			"select msg, thread, at, by, copied from sign where acc = ? and at > ? and by <> 'machine' order by at desc",
			...[acc, Date.now() - WAITS_MS],
		);
		for (const { thread, at, by } of signed)
			if (by === "own") answers.set(thread, Math.max(at, answers.get(thread) ?? 0));
		const all = new Map<string, Row>();
		for (const { msg, thread, at, by, copied } of signed) {
			const last = answers.get(thread) ?? 0;
			if (by === "own" || copied === 1 || at <= last || at <= (calm.get(thread) ?? 0) || all.has(thread)) continue;
			if (by === "list" && last === 0) continue;
			const row = this.#get<Row & { deleted: number }>("select * from msg where id = ?", msg);
			if (row === undefined || row.deleted === 1 || !inbox.includes(row.place)) continue;
			if (!this.#answered(acc, thread, at)) all.set(thread, row);
		}
		this.#waits.set(acc, { of, all });
		return all;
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
		if (act === "seen" || act === "unseen")
			this.#run("update msg set seen = ? where id = ?", act === "seen" ? 1 : 0, id);
		else if (act === "flag" || act === "unflag")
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
