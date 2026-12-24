// What is known here of a person's chats: a copy to list and search fast, in Pi's cache folder, which no backup takes.
// The phone has the originals. The keys (`keys.ts`) live in the same file, sealed.

import { chmodSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Chat, Found, Item, Kind, View } from "./contract.ts";
import { KEYS_SHAPE } from "./keys.ts";
import { jidNormalizedUser } from "./vendor/whatsapp-libs.cjs";
import { type File, type Said, shows } from "./words.ts";

/** Another shape: the copy is thrown away, and the phone linked again. */
const VERSION = 1;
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
};
type Row = Record<string, string | number | null>;

export class Copy {
	readonly db: DatabaseSync;
	readonly #files: string;
	readonly #alias = new Map<string, string>();

	constructor(folder: string, id: string) {
		mkdirSync(folder, { recursive: true, mode: 0o700 });
		const path = join(folder, `${id}.db`);
		this.#files = join(folder, `${id}-files`);
		mkdirSync(this.#files, { recursive: true, mode: 0o700 });
		let db = new DatabaseSync(path);
		const version = db.prepare("pragma user_version").get()!.user_version;
		if (version !== 0 && version !== VERSION) {
			db.close();
			for (const end of ["", "-wal", "-shm"]) rmSync(path + end, { force: true });
			db = new DatabaseSync(path);
		}
		db.exec("pragma journal_mode = wal; pragma synchronous = normal; pragma secure_delete = on;");
		if (db.prepare("pragma user_version").get()!.user_version === 0)
			db.exec(`begin; ${SHAPE} ${KEYS_SHAPE} pragma user_version = ${VERSION}; commit;`);
		chmodSync(path, 0o600);
		this.db = db;
		for (const { lid, pn } of this.#all("select lid, pn from alias")) this.#alias.set(lid as string, pn as string);
		this.trim();
	}
	static remove(folder: string, id: string): void {
		for (const end of [".db", ".db-wal", ".db-shm", "-files"])
			rmSync(join(folder, id + end), { recursive: true, force: true });
	}
	close(): void {
		this.db.close();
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
			for (const table of ["alias", "person", "chat", "msg", "reaction"]) this.db.exec(`delete from ${table}`);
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
		}
		for (const table of ["msg", "reaction"]) {
			this.#run(`update or ignore ${table} set chat = ? where chat = ?`, pn, lid);
			this.#run(`delete from ${table} where chat = ?`, lid);
			this.#run(`update or ignore ${table} set sender = ? where sender = ?`, pn, lid);
		}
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
		for (const [name, value] of Object.entries(part))
			if (value !== undefined) this.#run(`update chat set ${name} = ? where jid = ?`, value, chat);
	}
	more(jid: string, unread: number): void {
		this.touch(jid, {});
		this.#run("update chat set unread = max(unread, 0) + ? where jid = ?", unread, this.is(jid));
	}
	unread(jid: string): number {
		return (this.#get("select unread from chat where jid = ?", this.is(jid))?.unread as number | undefined) ?? 0;
	}
	/** Whether it was new here. One already here is written over only by its own words, late to be read. */
	put({ chat, id, mine, sender, at, kind, text, file, quote, status, raw }: Message): boolean {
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
	#chat(row: Row): Chat {
		const jid = row.jid as string;
		const last = this.#get(
			"select sender, mine, kind, text from msg where chat = ? order by at desc, n desc limit 1",
			jid,
		);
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
	#named(text: string): string {
		return text.replace(/@(\d{6,20})\b/g, (whole, digits: string) => {
			for (const end of ["@s.whatsapp.net", "@lid"]) {
				const jid = this.is(digits + end);
				if (this.#get("select 1 from person where jid = ?", jid) !== undefined) return `@${this.nameOf(jid)}`;
			}
			return whole;
		});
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
