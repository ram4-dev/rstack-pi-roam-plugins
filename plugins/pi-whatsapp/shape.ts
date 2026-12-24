// What 0.2.0 adds to a copy made by 0.1.2, beside what was there and touching none of it: the keys live in the same file,
// and without them the phone has to be linked again. The file's own version stays 1, as another makes 0.1.2 delete it
// all: so one can go back, and forth again.

import { closeSync, existsSync, fsyncSync, openSync, renameSync, rmSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { KEYS_SHAPE } from "./keys.ts";

/** For the tests: told each step, which may end there. */
export const probe: { step?: ((at: string, db: DatabaseSync) => void) | undefined } = {};

/**
 * Of each chat: since when there is something not read; when the person was last named, and by which message; and up to
 * when nothing waits for them. `mark`: up to which message mentions were looked for.
 */
const tables = (where: "main" | "temp") => `
create table ${where}.wait (
	jid text primary key, since int not null default 0, named int not null default 0, naming text not null default '',
	settled int not null default 0
) without rowid;
create table ${where}.mark (name text primary key, value int not null) without rowid;
insert into ${where}.wait (jid, settled) select jid, at from main.chat where unread = 0;
`;
const ENDS = ["", "-journal", "-wal", "-shm"];
const has = (db: DatabaseSync): boolean =>
	db.prepare("select count(*) as n from main.sqlite_master where type = 'table' and name in ('wait', 'mark')").get()!
		.n === 2;
export const spareOf = (path: string): string => path.replace(/\.db$/, ".keys");
export function dropSpare(path: string): void {
	for (const end of ["", ".part"]) for (const more of ENDS) rmSync(spareOf(path) + end + more, { force: true });
}

/** The keys, whole and in the disk, in a file of their own. Sealed there as they are here. */
function spareKeys(db: DatabaseSync, path: string): void {
	const part = `${spareOf(path)}.part`;
	for (const end of ENDS) rmSync(part + end, { force: true });
	// Made first, so that nobody else can read it at any moment.
	closeSync(openSync(part, "wx", 0o600));
	db.prepare("attach ? as spare").run(part);
	try {
		db.exec(`
			pragma spare.synchronous = full;
			begin immediate;
			${KEYS_SHAPE.replace("exists sealed", "exists spare.sealed")}
			insert into spare.sealed select * from main.sealed;
			commit;
		`);
	} catch (error) {
		if (db.isTransaction) db.exec("rollback");
		throw error;
	} finally {
		db.exec("detach spare");
	}
	const file = openSync(part, "r+");
	fsyncSync(file);
	closeSync(file);
	renameSync(part, spareOf(path));
}

/**
 * All of it or nothing. If it can't be (no room, a disk that fails), the copy stays as 0.1.2 left it and works the same:
 * what is new lives in memory, and is tried again the next time. Answers whether it is in the disk.
 */
export function widen(db: DatabaseSync, path: string, heard: (error: unknown) => void): boolean {
	db.exec("pragma temp_store = memory");
	if (has(db)) return true;
	try {
		const linked = db.prepare("select count(*) as n from main.sealed").get()!.n !== 0;
		probe.step?.("start", db);
		if (linked) spareKeys(db, path);
		probe.step?.("keys", db);
		db.exec("begin immediate");
		probe.step?.("begun", db);
		db.exec(tables("main"));
		probe.step?.("made", db);
		db.exec("commit");
		probe.step?.("done", db);
		return true;
	} catch (error) {
		if (db.isTransaction) db.exec("rollback");
		heard(error);
		if (has(db)) return true;
		db.exec(tables("temp"));
		return false;
	}
}

const DAMAGED = new Set([11, 26]);
/** A file that isn't a database any more, with the keys still beside it: only the chats are lost. */
export function rescued(path: string, error: unknown, open: () => DatabaseSync): DatabaseSync {
	const code = (error as { errcode?: number }).errcode ?? 0;
	if (!DAMAGED.has(code & 0xff) || !existsSync(spareOf(path))) throw error;
	for (const end of ENDS) rmSync(path + end, { force: true });
	const db = open();
	db.prepare("attach ? as spare").run(spareOf(path));
	db.exec("insert or replace into main.sealed select * from spare.sealed; detach spare;");
	return db;
}
