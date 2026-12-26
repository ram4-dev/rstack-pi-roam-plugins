// Every account of this Pi: whose it is, its connection and its copy. Whoever asks says who they are, and nothing is
// answered about another person's.

import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { PersonId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { gotAt, plain } from "./addresses.ts";
import type { Original } from "./answer.ts";
import type { ACTIONS, Account, Message, Reason, Row, RowsAsk, Sender, Thread, WaitRow } from "./contract.ts";
import { cidOf } from "./decode.ts";
import * as google from "./google.ts";
import type { Incoming, Unread } from "./inbox.contract.ts";
import {
	type Fresh,
	Index,
	LIMITS,
	type Row as Mail,
	type Person,
	type Said,
	type Shape,
	type Waits,
} from "./index-db.ts";
import { Letters, type LettersKeep, type Post } from "./letters.ts";
import { connect, type Login, Mailbox } from "./mailbox.ts";
import { nameOf, type Someone, someoneOf } from "./people.ts";
import { picturesOf } from "./pictures.ts";
import { plainOf, tidy } from "./plain-text.ts";
import type { Kind } from "./provider-kinds.ts";
import { HOSTS, KEEPS, usersOf, WAYS } from "./providers.ts";
import { threadId } from "./route.ts";
import { bodyPage, cleaned } from "./safe-html.ts";
import { type MailScope, scopeOf } from "./scope.ts";
import type { Kept } from "./store.ts";
import { MailError, type Trouble, type Try, triesOf, troubleOf } from "./trouble.ts";

/** What the vault keeps of an account. */
export type Secret =
	| { readonly kind: "password"; readonly password: string }
	| { readonly kind: "google"; readonly client: google.Client; readonly refresh: string };
type Act = (typeof ACTIONS)[number];

/** Where accounts and secrets are kept: Pi's store and vault, told apart from here for the tests. */
export type Keep = {
	readonly accounts: () => Promise<readonly Kept[]>;
	readonly put: (row: Kept) => Promise<void>;
	readonly change: (id: string, part: Partial<Kept>) => Promise<void>;
	readonly drop: (id: string) => Promise<void>;
	readonly secret: (token: string) => Promise<Secret>;
	readonly hide: (secret: Secret) => Promise<string>;
	readonly forget: (token: string) => Promise<void>;
	readonly letters: LettersKeep;
};
type Open = { row: Kept; readonly acc: number; readonly box: Mailbox; readonly login: () => Promise<Login> };
type Asked = {
	readonly owner: PersonId;
	readonly place: WorkspaceId;
	readonly account?: string | undefined;
	readonly name: string;
	readonly address: string;
	readonly others: readonly string[];
};
type Attempt = Asked & {
	readonly client: google.Client;
	readonly state: string;
	readonly verifier: string;
	readonly until: number;
};

/** How long an act can be taken back: until then the mail server is told nothing. */
const UNDO_MS = 8_000;
const REFRESH_MS = 10_000;
/** The most of a conversation that goes to an agent. */
const GIVEN = { messages: 40, letters: 30_000 };
const KNOWN_MS = 7 * 86_400_000;
const ATTEMPT_MS = 15 * 60_000;
const SHOWN_MS = 2 * 60_000;
/** Opened by a program of the person's own, these may run what is in them. */
const RUNS =
	/\.(x?html?|svg|xml|m?js|vbs?|wsf|hta|exe|msi|com|bat|cmd|ps1|sh|scr|jar|app|dmg|pkg|apk|lnk|url|iso|img|reg|do[ct]m|xl[st]m|pp[st]m)$/i;
type Named = { scope: string; name: string; account: string };
/** What a whole folder is looked through for an agent, at most. */
const RECENT = 500;
/** The folders every account has, as the page calls them; in a name that is kept, so in one language. */
const PLACES: Readonly<Record<string, string>> = { inbox: "Bandeja", sent: "Enviados" };
const MADE = { archive: "Archive", trash: "Trash" } as const;

export class Hub {
	readonly #index: Index;
	/** What the person writes and sends. */
	readonly letters: Letters;
	readonly #keep: Keep;
	readonly #root: WorkspaceId;
	readonly #changed: () => void;
	readonly #open = new Map<string, Open>();
	readonly #attempts = new Map<string, Attempt>();
	/** Pages ready for their frame, by who may load them. */
	readonly #pages = new Map<string, { readonly page: string; readonly until: number }>();
	/** The messages whose pictures were already looked for again. */
	readonly #again = new Set<number>();
	#turn: Promise<unknown> = Promise.resolve();
	#closing = false;

	constructor(parts: { cacheDir: string; dataDir: string; keep: Keep; root: WorkspaceId; changed: () => void }) {
		this.#index = new Index(join(parts.cacheDir, "ram4.mail"));
		this.#keep = parts.keep;
		this.#root = parts.root;
		this.#changed = parts.changed;
		this.letters = new Letters({
			...{ keep: parts.keep.letters, post: this.#post(), changed: parts.changed },
			folder: join(parts.dataDir, "ram4.mail"),
		});
	}
	async start(): Promise<void> {
		const rows = await this.#keep.accounts();
		this.#index.forgetAllBut(rows.map(({ id }) => id));
		this.#index.sweepFiles();
		for (const row of rows) this.#begin(row);
		await this.letters.start();
		this.#changed();
	}
	async stop(): Promise<void> {
		this.#closing = true;
		await this.letters.stop();
		await Promise.all([...this.#open.values()].map(({ box }) => box.stop()));
		this.#index.close();
	}
	#begin(row: Kept): void {
		const acc = this.#index.account(row.id);
		let kept: { readonly login: Login; readonly until: number } | undefined;
		this.#index.own(acc, [row.address, ...row.others]);
		const enter = async (): Promise<Login> => {
			if (kept !== undefined && kept.until > Date.now()) return kept.login;
			const secret = await this.#keep.secret(row.token);
			const login = await loginOf(secret);
			// A password is asked of the vault each time; a token Google gave lasts its hour.
			if ("expires" in login) kept = { login, until: login.expires - 10 * 60_000 };
			return login;
		};
		const box = new Mailbox({
			...{ index: this.#index, acc, host: HOSTS[row.kind], changed: this.#changed },
			users: row.user === "" ? usersOf(row.kind, row.address) : [row.user],
			login: enter,
			entered: (user) => {
				if (user !== row.user) void this.#keep.change(row.id, { user }).catch(() => undefined);
			},
			turn: (fn) => {
				const mine = this.#turn.then(fn);
				this.#turn = mine.catch(() => undefined);
				return mine;
			},
		});
		this.#open.set(row.id, { row, acc, box, login: enter });
		box.start();
	}

	// Whose, and from where.

	#mine(owner: PersonId, from: WorkspaceId): Open[] {
		return [...this.#open.values()].filter(
			({ row }) => row.owner === owner && (from === this.#root || row.place === from),
		);
	}
	#one(owner: PersonId, id: string): Open {
		const open = this.#open.get(id);
		// The same words for another person's as for none.
		if (open === undefined || open.row.owner !== owner) throw new MailError("host");
		return open;
	}
	#message(owner: PersonId, id: number): { readonly open: Open; readonly row: Mail } {
		const row = this.#index.row(id);
		const open = [...this.#open.values()].find(({ acc }) => acc === row?.acc);
		if (row === undefined || open === undefined || open.row.owner !== owner) throw new MailError("host");
		return { open, row };
	}
	#places({ acc }: Open, place: string): number[] {
		const folders = this.#index.folders(acc);
		if (place.startsWith("folder:"))
			return folders.filter(({ id }) => id === Number(place.slice(7))).map(({ id }) => id);
		return folders
			.filter(({ role }) => role === place || (place === "archive" && role === "all"))
			.map(({ id }) => id);
	}

	accounts(owner: PersonId, from: WorkspaceId): Account[] {
		const all = [...this.#open.values()].filter(({ row }) => row.owner === owner);
		return this.#mine(owner, from).map((open) => {
			const { row, acc, box } = open;
			const { state, trouble, tries, filling, refused, synced } = box.status;
			return {
				...{ id: row.id, name: row.name, kind: row.kind, address: row.address, others: [...row.others] },
				...{ here: row.place !== this.#root, hue: (all.indexOf(open) % 6) + 1, state },
				...(trouble === undefined ? {} : { trouble }),
				tries: [...tries],
				...{ filling, refused, synced, unread: this.#index.unread(this.#places(open, "inbox")) },
				labels: row.kind === "gmail",
				own: this.#index
					.folders(acc)
					.filter(({ role }) => role === "")
					.map(({ id, name }) => ({ id, name })),
			};
		});
	}

	elsewhere(owner: PersonId, from: WorkspaceId): { id: string; name: string; address: string }[] {
		const here = new Set(this.#mine(owner, from));
		return [...this.#open.values()]
			.filter((open) => open.row.owner === owner && !here.has(open))
			.map(({ row: { id, name, address } }) => ({ id, name, address }));
	}

	// Reading.

	#hidden(open: readonly Open[]): number[] {
		return open.flatMap((each) => [...this.#places(each, "trash"), ...this.#places(each, "junk")]);
	}
	list(
		owner: PersonId,
		from: WorkspaceId,
		{
			account,
			place,
			got,
			words,
			limit,
		}: { account: string; place: string; got: string; words: string; limit: number },
	): { rows: Row[]; more: boolean; older: boolean } {
		const open = this.#mine(owner, from).filter(({ row }) => account === "" || row.id === account);
		const accs = open.map(({ acc }) => acc);
		const places = open.flatMap((each) => this.#places(each, place));
		let found: Mail[];
		if (words.trim() !== "") found = this.#index.search(accs, this.#hidden(open), words, limit + 1);
		else if (place === "starred") found = this.#index.starred(accs, this.#hidden(open), limit + 1);
		else {
			found = this.#index.list(places, limit + 1, got);
			// Opened: looked at again, unless it just was. The inbox is followed all the time.
			for (const each of open)
				for (const id of this.#places(each, place))
					if (place !== "inbox" && Date.now() - this.#index.folder(id)!.synced > 60_000) each.box.want(id);
		}
		const byAcc = new Map(open.map((each) => [each.acc, each]));
		const mineToo = place === "sent" || place === "drafts";
		return {
			rows: found.slice(0, limit).map((row) => this.#row(row, byAcc.get(row.acc)!, mineToo)),
			more: found.length > limit,
			older:
				words.trim() === "" &&
				place !== "starred" &&
				places.some((id) => {
					const { more, low } = this.#index.folder(id)!;
					return more === 1 && low > 0;
				}),
		};
	}
	#row(row: Mail, { row: of }: Open, mineToo = false): Row {
		const { count, unread, files, flagged } = this.#index.about(row.acc, row.thread);
		const [to] = JSON.parse(row.dest) as [Person[]];
		return {
			...{ got: row.got === of.address.toLowerCase() ? "" : row.got, account: of.id, thread: row.thread },
			who: mineToo ? to.map(named).join(", ") : named({ name: row.who, address: row.addr }),
			...{ subject: row.subject, start: row.start.trim(), at: row.at, count },
			...{ unread: unread === 1, starred: flagged === 1, files: files === 1, labels: ownLabels(row) },
		};
	}

	// What needs the person's attention.

	#waits(open: Open): Waits {
		// Whoever the person answers from one of their accounts, they know in all.
		const accs = [...this.#open.values()].filter(({ row }) => row.owner === open.row.owner).map(({ acc }) => acc);
		return this.#index.waiting(open.acc, this.#places(open, "inbox"), accs);
	}
	waiting(owner: PersonId, from: WorkspaceId): { waits: number; firsts: number } {
		const all = this.#mine(owner, from).map((open) => this.#waits(open));
		return {
			waits: all.reduce((sum, { all }) => sum + all.size, 0),
			firsts: all.reduce((sum, { firsts }) => sum + firsts.size, 0),
		};
	}
	isWaiting(owner: PersonId, account: string, thread: string): boolean {
		return this.#waits(this.#one(owner, account)).all.has(thread);
	}
	/** The first contacts in doubt, newest first. */
	firstRows(owner: PersonId, from: WorkspaceId, account: string, limit: number): WaitRow[] {
		return this.#mine(owner, from)
			.filter(({ row }) => account === "" || row.id === account)
			.flatMap((open) => [...this.#waits(open).firsts.values()].map((row) => ({ open, row })))
			.sort((a, b) => b.row.at - a.row.at)
			.slice(0, limit)
			.map(({ open, row }) => ({ ...this.#row(row, open), waits: false, address: row.addr }));
	}
	// For the Inbox to say what needs the person (`inbox.contract.ts`).

	#unreadOf(open: Open, { thread, at, msgid, id, addr, who, said, older }: Fresh): Unread {
		return {
			...{ conversation: threadId(open.row.id, thread), at, said, older },
			// Its own name when it has one: the copy, or the account, can be made again, and it is the same mail.
			message: `${plain(open.row.address)} ${msgid || id}`,
			// Who an answer would go to can be anybody: that says nothing of who sends it.
			who: plain(addr) === who ? who : `${plain(addr)} ${who}`,
		};
	}
	/** All that isn't read since `since`. */
	unreadSince(owner: PersonId, since: number): Unread[] {
		return this.#mine(owner, this.#root).flatMap((open) =>
			this.#index.fresh(open.acc, this.#places(open, "inbox"), since).map((each) => this.#unreadOf(open, each)),
		);
	}
	/** One of those as it is now; `undefined`: read, put aside, or gone. */
	unreadOne(owner: PersonId, message: string): Incoming | undefined {
		const cut = message.indexOf(" ");
		const open = this.#mine(owner, this.#root).find(({ row }) => plain(row.address) === message.slice(0, cut));
		if (open === undefined) return undefined;
		const [found] = this.#index.fresh(open.acc, this.#places(open, "inbox"), 0, message.slice(cut + 1));
		const row = found === undefined ? undefined : this.#index.row(found.id);
		if (found === undefined || row === undefined) return undefined;
		const { proved, ...own } = this.#index.ownOf(found.id);
		return {
			...this.#unreadOf(open, found),
			...own,
			...{ from: row.who, site: row.addr.split("@").at(-1) ?? "", subject: row.subject, mail: true, group: false },
			proved: proved && open.row.kind === "gmail" && plain(row.addr) === found.who,
		};
	}
	/** Whether the person wrote to `who` from any account, or `who` has written to one for long. */
	knows(owner: PersonId, who: string): boolean {
		return this.#mine(owner, this.#root).some(({ acc }) => this.#index.known(acc, who, Date.now() - KNOWN_MS));
	}
	/** Why each one needs attention. */
	reasons(owner: PersonId, from: WorkspaceId): { account: string; thread: string; why: Reason }[] {
		return this.#mine(owner, from).flatMap((open) => {
			const { all, whys } = this.#waits(open);
			return [...all.keys()].map((thread) => ({
				...{ account: open.row.id, thread },
				why: whys.get(thread) as Reason,
			}));
		});
	}
	/** Whom a conversation is with, to know them by (`""`: only the person), and what the person said of them. */
	sender(owner: PersonId, account: string, thread: string): { from: string; said: Said } {
		const { acc } = this.#one(owner, account);
		const { from } = this.standing(owner, account, thread);
		return { from, said: from === "" ? "" : this.#index.said(acc, from) };
	}
	tell(owner: PersonId, account: string, from: string, said: Said): void {
		this.#index.tell(this.#one(owner, account).acc, from, said);
		this.#changed();
	}
	standing(
		owner: PersonId,
		account: string,
		thread: string,
	): { waits: boolean; first: boolean; quiet: boolean; from: string } {
		const open = this.#one(owner, account);
		const { all, firsts } = this.#waits(open);
		const own = [open.row.address, ...open.row.others].map(plain);
		const last = this.#messages(open, thread).rows.findLast((row) => !own.includes(this.#index.whoOf(row)));
		const from = last === undefined ? "" : this.#index.whoOf(last);
		const quiet = from !== "" && this.#index.said(open.acc, from) === "never";
		return { waits: all.has(thread), first: firsts.has(thread), quiet, from };
	}
	quiet(owner: PersonId, account: string, from: string, on: boolean): void {
		this.tell(owner, account, from, on ? "never" : "");
	}
	settle(owner: PersonId, account: string, thread: string, done: boolean): void {
		const open = this.#one(owner, account);
		const { rows } = this.#messages(open, thread);
		if (rows.length > 0) this.#index.calm(open.acc, thread, done ? Math.max(...rows.map(({ at }) => at)) : 0);
		this.#changed();
	}
	/** The inbox, by who waits or by what isn't read; with `words`, whatever is found, as `list`. */
	rows(
		owner: PersonId,
		from: WorkspaceId,
		{ account, view, words, people, limit }: RowsAsk,
	): { rows: WaitRow[]; more: boolean } {
		const open = this.#mine(owner, from).filter(({ row }) => account === "" || row.id === account);
		const byAcc = new Map(open.map((each) => [each.acc, each]));
		const places = open.flatMap((each) => this.#places(each, "inbox"));
		// Of some people only: looked for among as many as the list ever gives.
		const most = people.length === 0 ? limit + 1 : 5_000;
		const sought = words.trim();
		let found: Mail[];
		if (sought !== "")
			found = this.#index.search(
				open.map(({ acc }) => acc),
				this.#hidden(open),
				sought,
				most,
			);
		else if (view === "waits")
			found = open.flatMap((each) => [...this.#waits(each).all.values()]).sort((a, b) => b.at - a.at);
		else found = view === "unread" ? this.#index.unreadRows(places, most) : this.#index.list(places, most);
		if (people.length > 0)
			found = found.filter(({ addr }) => people.some((each) => each.toLowerCase() === addr.toLowerCase()));
		return {
			rows: found.slice(0, limit).map((row) => {
				const of = byAcc.get(row.acc)!;
				const waits = this.#waits(of).all.get(row.thread);
				// The words of who waits, though a notice came after.
				return { ...this.#row(waits ?? row, of), at: row.at, waits: waits !== undefined, address: row.addr };
			}),
			more: found.length > limit,
		};
	}
	older(owner: PersonId, from: WorkspaceId, { account, place }: { account: string; place: string }): void {
		for (const open of this.#mine(owner, from).filter(({ row }) => account === "" || row.id === account))
			for (const id of this.#places(open, place)) {
				const { want, more } = this.#index.folder(id)!;
				if (more === 1 && this.#index.count(id) >= want) this.#index.setFolder(id, { want: want + LIMITS.older });
				open.box.poke();
			}
	}
	/** Whether every account could be asked. */
	async find(
		owner: PersonId,
		from: WorkspaceId,
		{ account, words }: { account: string; words: string },
	): Promise<boolean> {
		const open = this.#mine(owner, from).filter(({ row }) => account === "" || row.id === account);
		const asked = await Promise.allSettled(
			open.map(({ acc, box }) => {
				const folders = this.#index.folders(acc);
				const all = folders.filter(({ role }) => role === "all");
				const rest = folders.filter(({ role }) => ["inbox", "archive", "sent", ""].includes(role)).slice(0, 20);
				return box.find(
					(all.length > 0 ? all : rest).map(({ id }) => id),
					words,
				);
			}),
		);
		this.#changed();
		return asked.every(({ status }) => status === "fulfilled");
	}
	/** Tries again who waits, and looks at the inboxes; not oftener than every few seconds. */
	refresh(owner: PersonId, from: WorkspaceId): void {
		for (const { acc, box } of this.#mine(owner, from)) {
			const { state, synced } = box.status;
			box.lookAtSent();
			if (state === "waiting") box.poke();
			else if (Date.now() - synced > REFRESH_MS)
				for (const { id, role } of this.#index.folders(acc)) if (role === "inbox") box.want(id);
		}
	}
	/** The messages of a conversation, one row each, however many folders it is in. */
	#messages({ acc }: Open, thread: string): { readonly rows: Mail[]; readonly twins: Mail[] } {
		const roles = new Map(this.#index.folders(acc).map(({ id, role }) => [id, role]));
		const rank = ({ folder, place }: Mail) =>
			place === 0 ? 3 : roles.get(folder) === "inbox" ? 0 : roles.get(folder) === "all" ? 2 : 1;
		const rows: Mail[] = [];
		const twins: Mail[] = [];
		const known = new Set<string>();
		for (const row of this.#index.thread(acc, thread).sort((a, b) => rank(a) - rank(b))) {
			const key = row.gid || row.msgid || String(row.id);
			(known.has(key) ? twins : rows).push(row);
			known.add(key);
		}
		return { rows: rows.sort((a, b) => a.at - b.at || a.id - b.id), twins };
	}
	thread(owner: PersonId, account: string, thread: string): Thread | undefined {
		const open = this.#one(owner, account);
		const { rows } = this.#messages(open, thread);
		if (rows.length === 0) return undefined;
		const roles = new Map(this.#index.folders(open.acc).map(({ id, role }) => [id, role]));
		const places = [...new Set(rows.map(({ place }) => roles.get(place)))].filter((role) => role !== undefined);
		return {
			...{ subject: rows[0]!.subject, starred: rows.some(({ flagged }) => flagged === 1) },
			...{ unread: rows.some(({ seen }) => seen === 0), labels: [...new Set(rows.flatMap(ownLabels))] },
			...{ places, folder: rows.find(({ place }) => roles.get(place) === "")?.place ?? 0 },
			messages: rows.map(messageOf),
		};
	}
	/** What it says, brought here whole if it wasn't. */
	async #body(owner: PersonId, id: number): Promise<{ html: string; plain: string; pictures: string }> {
		const { open, row } = this.#message(owner, id);
		let kept = this.#index.body(id);
		const bring = async () => {
			const { html, plain, pictures } = await open.box.body(row);
			const brought = { html, plain, pictures: JSON.stringify(pictures) };
			if (this.#index.row(id) !== undefined) this.#index.setBody(id, html, plain, brought.pictures);
			return brought;
		};
		// Kept by an earlier version without a picture the mail names in another way: brought again, once.
		if (kept?.pictures === "{}" && /["'(]cid:/i.test(kept.html) && !this.#again.has(id)) {
			this.#again.add(id);
			kept = await bring().catch(() => kept);
		}
		kept ??= await bring();
		return kept;
	}
	/** A message's text; or, if it is HTML, a page of its own, kept a moment for its frame to load. */
	async body(
		owner: PersonId,
		id: number,
		images: boolean,
	): Promise<{ kind: "text"; text: string } | { kind: "html"; blocked: number }> {
		const kept = await this.#body(owner, id);
		if (kept.html === "") return { kind: "text", text: kept.plain.replace(/\r\n/g, "\n") };
		const inside = Object.assign(Object.create(null), JSON.parse(kept.pictures)) as Record<string, string>;
		for (const [cid, data] of Object.entries(inside)) inside[cidOf(cid)] = data;
		const own = (address: string) => (/^cid:/i.test(address) ? inside[cidOf(address.slice(4))] : undefined);
		let clean = cleaned(kept.html, own);
		if (images && clean.remote.length > 0) {
			const brought = await picturesOf(clean.remote);
			clean = cleaned(kept.html, (address) => own(address) ?? brought.get(address));
		}
		const now = Date.now();
		for (const [key, { until }] of this.#pages) if (until < now || this.#pages.size > 8) this.#pages.delete(key);
		this.#pages.set(`${owner} ${id} ${images}`, { page: bodyPage(clean), until: now + SHOWN_MS });
		return { kind: "html", blocked: images ? 0 : clean.remote.length };
	}
	page(owner: PersonId, id: number, images: boolean): string | undefined {
		return this.#pages.get(`${owner} ${id} ${images}`)?.page;
	}
	/** A file, brought here whole if it wasn't. */
	async file(owner: PersonId, id: number, part: string): Promise<{ path: string; size: number; name: string }> {
		const { open, row } = this.#message(owner, id);
		const wanted = (JSON.parse(row.shape) as Shape).parts.find((each) => each.part === part);
		if (wanted === undefined) throw new MailError("host");
		const { name } = wanted;
		const kept = this.#index.file(id, part);
		if (kept !== undefined) return { ...kept, name };
		const made = this.#index.newFile();
		const size = await open.box.file(row, wanted, made.path);
		this.#index.setFile(id, part, made.name, size);
		return { path: made.path, size, name };
	}
	keptFile(owner: PersonId, id: number, part: string): { path: string; size: number; name: string } | undefined {
		const { row } = this.#message(owner, id);
		const name = (JSON.parse(row.shape) as Shape).parts.find((each) => each.part === part)?.name;
		const kept = this.#index.file(id, part);
		return kept === undefined || name === undefined ? undefined : { ...kept, name };
	}

	// Writing and sending: what `letters.ts` needs of the accounts.

	#own({ row }: Open): string[] {
		return [row.address, ...row.others];
	}
	#ofPerson(owner: PersonId): Open[] {
		return [...this.#open.values()].filter(({ row }) => row.owner === owner);
	}
	#named(open: Open, address: string): string {
		return nameOf(this.#index.signedAs(open.acc, address), address);
	}
	/** Whom the person wrote to, those they wrote to last first; an address is never found by a stranger's word. */
	known(owner: PersonId, words: string): Someone[] {
		const sought = words.trim().toLowerCase();
		if (sought === "") return [];
		const found = new Map<string, Someone>();
		for (const each of this.#index.writtenTo(this.#ofPerson(owner).map(({ acc }) => acc))) {
			const one = someoneOf(each);
			if (one === undefined) continue;
			const key = one.address.toLowerCase();
			if (found.has(key) || !`${one.name} ${key}`.toLowerCase().includes(sought)) continue;
			found.set(key, one);
			if (found.size === 6) break;
		}
		return [...found.values()];
	}
	/** Those written down; how each stands is `letters.ts`'s to say. */
	senders(owner: PersonId): Omit<Sender, "stands">[] {
		return this.#ofPerson(owner).flatMap((open) =>
			this.#own(open).flatMap((address) => {
				const known = someoneOf({ name: "", address })?.address;
				return known === undefined
					? []
					: [{ account: open.row.id, address: known, name: this.#named(open, known) }];
			}),
		);
	}
	#post(): Post {
		const at = (id: string) => this.#open.get(id);
		return {
			senders: (owner) => this.senders(owner),
			mine: (owner) => this.#ofPerson(owner).flatMap((open) => this.#own(open)),
			may: (owner, account, address) => {
				const open = at(account);
				if (open === undefined || open.row.owner !== owner) return false;
				const own = this.#own(open);
				if (own.some((each) => each.toLowerCase() === address.toLowerCase())) return true;
				// At the person's own domain, one that mail came to.
				return (
					someoneOf({ name: "", address })?.address === address &&
					gotAt([address], own) === address.toLowerCase() &&
					this.#index.gotOf(open.acc).includes(address.toLowerCase())
				);
			},
			signedAs: (account, address) => {
				const open = at(account);
				return open === undefined ? "" : this.#named(open, address);
			},
			way: async (account) => {
				const open = at(account);
				if (open === undefined) return undefined;
				const { kind, address, user } = open.row;
				return {
					way: WAYS[kind],
					// Here Apple asks for the whole address; the name that worked for reading, if it doesn't.
					users: [...new Set([address, ...(user === "" ? [] : [user])])],
					login: open.login,
				};
			},
			keeps: (account) => KEEPS[at(account)?.row.kind ?? "gmail"],
			main: (account) => at(account)?.row.address ?? "",
			sentFrom: async (account, msgid) => {
				const open = at(account);
				if (open === undefined) throw new MailError("host");
				return open.box.sentFrom(msgid);
			},
			keepSent: async (account, msgid, mail, when) => {
				const open = at(account);
				if (open === undefined) throw new MailError("host");
				return open.box.keepSent(msgid, mail, when);
			},
			wantSent: (account) => at(account)?.box.wantSent(),
			named: (owner, account, { thread, key }) => {
				const { rows } = this.#messages(this.#one(owner, account), thread);
				return rows.find((row) => keyOf(row) === key)?.id;
			},
			original: async (owner, message) => {
				const { open, row } = this.#message(owner, message);
				const { refs, replyTo } = await open.box.origin(row);
				const { html, plain } = await this.#body(owner, message);
				const [to, cc] = JSON.parse(row.dest) as [Person[], Person[]];
				// What the person sent says whom it was from, and not that whoever got it is them.
				const sent = this.#places(open, "sent");
				const own =
					sent.includes(row.place) ||
					sent.includes(row.folder) ||
					(JSON.parse(row.labels) as string[]).includes("\\Sent");
				const got = own ? row.addr.toLowerCase() : row.got;
				return {
					...{ account: open.row.id, thread: row.thread, got, msgid: row.msgid, refs, replyTo, to, cc },
					...{ from: { name: row.who, address: row.addr }, subject: row.subject, at: row.at },
					text: html === "" ? tidy(plain) : plainOf(html),
				} satisfies Original & { account: string; thread: string; got: string };
			},
			file: (owner, message, part) => this.file(owner, message, part),
		};
	}

	// For agents a person let in (`agents.ts`): only ever one person's, and only read.

	/** Every folder and label of a person's, to open as a whole; not what was thrown away. */
	openable(owner: PersonId): Named[] {
		return [...this.#open.values()]
			.filter(({ row }) => row.owner === owner)
			.flatMap(({ row, acc }) =>
				this.#index
					.folders(acc)
					.filter(({ role }) => ["inbox", "sent", ""].includes(role))
					.map(({ id, role, name }) => ({
						scope: scopeOf({ kind: "place", account: row.id, id: role === "" ? `folder:${id}` : role }),
						name: role === "" ? name : (PLACES[role] ?? name),
						account: row.name,
					})),
			);
	}
	described(owner: PersonId, { kind, account, id }: MailScope, scope: string): Named | undefined {
		const open = this.#open.get(account);
		if (open === undefined || open.row.owner !== owner) return undefined;
		if (kind === "place") return this.openable(owner).find((each) => each.scope === scope);
		const [first] = this.#messages(open, id).rows;
		return first === undefined ? undefined : { scope, name: first.subject, account: open.row.name };
	}
	/** The newest of them, oldest first, in words. */
	async said(
		owner: PersonId,
		{ kind, account, id }: MailScope,
		{ unread, before, limit }: { unread: boolean; before?: number; limit: number },
	): Promise<{ messages: { who: string; at: number; text: string; unread: boolean; key: string }[]; left: number }> {
		const open = this.#one(owner, account);
		const all = (
			kind === "thread" ? this.#messages(open, id).rows : this.#index.recent(this.#places(open, id), RECENT)
		).filter(({ seen, at }) => (!unread || seen === 0) && (before === undefined || at <= before));
		const messages = [];
		for (const row of all.slice(-limit)) {
			// One that can't be brought now doesn't hide the others.
			const body = await this.#body(owner, row.id).catch(() => undefined);
			const text =
				body === undefined
					? `[${row.start.trim()}… the rest can't be reached now]`
					: body.html === ""
						? tidy(body.plain)
						: plainOf(body.html);
			const from = row.who === "" ? row.addr : `${row.who} <${row.addr}>`;
			messages.push({
				...{ who: from, at: row.at, unread: row.seen === 0, key: keyOf(row) },
				text: kind === "thread" ? text : `${row.subject}\n\n${text}`,
			});
		}
		return { messages, left: Math.max(0, all.length - limit) };
	}

	/** For the person to give to an agent: the last of a conversation, or as much of it as fits, newest first to stay. */
	async given(
		owner: PersonId,
		account: string,
		thread: string,
		whole: boolean,
	): Promise<{ messages: { who: string; at: number; text: string }[]; cut: boolean; files: string[] }> {
		const scope = { kind: "thread", account, id: thread } as const;
		const { messages, left } = await this.said(owner, scope, { unread: false, limit: whole ? GIVEN.messages : 1 });
		const kept: typeof messages = [];
		let room = GIVEN.letters;
		for (const each of messages.toReversed()) {
			const text = each.text.slice(0, room);
			kept.unshift({ ...each, text });
			room -= text.length;
			if (room <= 0) break;
		}
		const long = kept.length < messages.length || room <= 0;
		const all = this.thread(owner, account, thread)?.messages ?? [];
		return {
			messages: kept.map(({ who, at, text }) => ({ who, at, text })),
			cut: long || (whole && left > 0),
			files: all.slice(-kept.length).flatMap(({ files }) => files.map(({ name }) => name)),
		};
	}

	// Acting.

	/** Done here at once; the mail server is told after, however long it takes to reach it. */
	async act(
		owner: PersonId,
		{
			account,
			thread,
			place,
			act,
			arg = "",
		}: { account: string; thread: string; place: string; act: Act; arg?: string },
	): Promise<string> {
		const open = this.#one(owner, account);
		const { acc, box, row } = open;
		const { rows, twins } = this.#messages(open, thread);
		const at = (role: string) => new Set(this.#places(open, role));
		const [sent, drafts, trash, junk, inbox] = ["sent", "drafts", "trash", "junk", "inbox"].map(at) as [
			...Set<number>[],
		] as [Set<number>, Set<number>, Set<number>, Set<number>, Set<number>];
		/** What was thrown away is another matter, unless it is there that the person looks. */
		const aside = place === "trash" ? trash : place === "junk" ? junk : undefined;
		const here = rows.filter(({ place: now }) =>
			aside === undefined ? !trash.has(now) && !junk.has(now) : aside.has(now),
		);
		const some = new Set(here.map(({ gid, msgid }) => gid || msgid));
		const alike = twins.filter(({ gid, msgid }) => some.has(gid || msgid));
		const now = (
			which: readonly Mail[],
			what: "seen" | "unseen" | "flag" | "unflag" | "label" | "unlabel",
			of = "",
		) => {
			// Elsewhere than in Gmail a copy in another folder is a message of its own.
			const both =
				row.kind === "gmail"
					? which
					: [...which, ...alike.filter(({ msgid }) => which.some((one) => one.msgid === msgid))];
			if (both.length > 0) this.#index.do(both, what, of, 0, undefined, row.kind === "gmail" ? alike : []);
			box.poke();
			this.#changed();
			return "";
		};
		switch (act) {
			case "read":
				return now(
					here.filter(({ seen }) => seen === 0),
					"seen",
				);
			case "unread":
				return now(here.filter(({ place: now }) => !sent.has(now)).slice(-1), "unseen");
			case "star":
				return now(here.slice(-1), "flag");
			case "unstar":
				return now(
					here.filter(({ flagged }) => flagged === 1),
					"unflag",
				);
			case "label":
			case "unlabel": {
				if (row.kind !== "gmail") throw new MailError("host");
				const label = this.#index.folders(acc).find(({ id, role }) => id === Number(arg) && role === "");
				if (label === undefined) throw new MailError("host");
				now(here, act, label.path);
				box.want(label.id);
				return "";
			}
		}
		let target = act === "move" ? this.#index.folder(Number(arg))?.id : this.#places(open, act)[0];
		if (target !== undefined && !this.#index.folders(acc).some(({ id }) => id === target)) target = undefined;
		if (target === undefined) {
			if (act !== "archive" && act !== "trash") throw new MailError("host");
			await box.make(MADE[act]);
			target = this.#index.folders(acc).find(({ role, path }) => role === act || path === MADE[act])?.id;
			if (target === undefined) throw new MailError("server");
		}
		const going = here.filter(({ place: now }) => {
			if (now === target || (now !== 0 && (sent.has(now) || drafts.has(now)))) return false;
			return act !== "archive" || inbox.has(now) || aside !== undefined;
		});
		if (going.length === 0) return "";
		const names = new Set(going.map(({ gid, msgid }) => gid || msgid));
		const with_ = row.kind === "gmail" ? alike.filter(({ gid }) => names.has(gid)) : [];
		const path = this.#index.folder(target)!.path;
		// Archived in Gmail it only leaves the inbox: its labels' folders keep it.
		const hides = act === "archive" ? with_.filter(({ folder }) => folder === target) : with_;
		const batch = this.#index.do(going, "move", path, Date.now() + UNDO_MS, target, hides);
		box.poke();
		this.#changed();
		return batch;
	}
	undo(owner: PersonId, account: string, thread: string, batch: string): boolean {
		const { acc } = this.#one(owner, account);
		const undone = this.#index.undo(acc, batch, thread);
		this.#changed();
		return undone;
	}
	noted(owner: PersonId, account: string): void {
		this.#one(owner, account).box.seenRefusals();
	}

	// Accounts.

	get root(): WorkspaceId {
		return this.#root;
	}
	async change(
		owner: PersonId,
		id: string,
		part: { name: string; others: readonly string[]; place: WorkspaceId | undefined },
	) {
		const open = this.#one(owner, id);
		const { name, others, place = open.row.place } = part;
		await this.#keep.change(id, { name, others: [...others], place });
		open.row = { ...open.row, name, others: [...others], place };
		this.#index.own(open.acc, [open.row.address, ...others]);
		this.#changed();
	}
	async show(owner: PersonId, id: string, place: WorkspaceId): Promise<void> {
		const { name, others } = this.#one(owner, id).row;
		await this.change(owner, id, { name, others, place });
	}
	async remove(owner: PersonId, id: string): Promise<void> {
		const { row, acc, box } = this.#one(owner, id);
		this.#open.delete(id);
		await box.stop();
		this.#index.forget(acc);
		await this.letters.left(id);
		const secret = await this.#keep.secret(row.token).catch(() => undefined);
		// The account goes last: a cut before leaves one that says it needs its password, and can be removed again.
		await this.#keep.forget(row.token);
		await this.#keep.drop(id);
		this.#changed();
		if (secret?.kind === "google") await google.revoke(secret.refresh);
	}
	/** Signs in once to see that it works; only then is anything kept. */
	async connect(
		{ kind, owner, place, account, name, address, others }: Asked & { readonly kind: Kind },
		secret: Secret,
	): Promise<string> {
		// The same mailbox again is the one there is.
		const before =
			account === undefined
				? [...this.#open.values()].find(
						({ row }) =>
							row.owner === owner && row.kind === kind && row.address.toLowerCase() === address.toLowerCase(),
					)
				: this.#one(owner, account);
		const users = usersOf(kind, address);
		const { client, user } = await connect(
			{ host: HOSTS[kind], users, login: () => loginOf(secret) },
			{ verifyOnly: true },
		);
		client.close();
		if (this.#closing) throw new MailError("network");
		const token = await this.#keep.hide(secret);
		const row: Kept = {
			...{ owner, name, kind, address, others: [...others], user, token },
			...{
				id: before?.row.id ?? randomUUID(),
				place: before?.row.place ?? place,
				made: before?.row.made ?? Date.now(),
			},
		};
		try {
			await this.#keep.put(row);
		} catch (error) {
			await this.#keep.forget(token);
			throw error;
		}
		if (before !== undefined) {
			this.#open.delete(row.id);
			await before.box.stop();
			// From Google's permission to a password: nobody uses that permission any more.
			if (secret.kind === "password") {
				const old = await this.#keep.secret(before.row.token).catch(() => undefined);
				if (old?.kind === "google") void google.revoke(old.refresh);
			}
			await this.#keep.forget(before.row.token);
			// Another mailbox than before: its copy is of no use.
			if (before.row.kind !== kind || before.row.address !== address) this.#index.forget(before.acc);
		}
		this.#begin(row);
		this.#changed();
		return row.id;
	}
	async google(asked: Asked, client: google.Client): Promise<{ url: string; attempt: string }> {
		let used = client;
		if (client.id === "") {
			if (asked.account === undefined) throw new MailError("client");
			const secret = await this.#keep.secret(this.#one(asked.owner, asked.account).row.token);
			if (secret.kind !== "google") throw new MailError("client");
			used = secret.client;
		}
		const { url, state, verifier } = google.start(used, asked.address);
		const now = Date.now();
		for (const [id, { until, owner }] of this.#attempts)
			if (until < now || owner === asked.owner) this.#attempts.delete(id);
		const attempt = randomUUID();
		this.#attempts.set(attempt, { ...asked, client: used, state, verifier, until: now + ATTEMPT_MS });
		return { url, attempt };
	}
	async googleBack(owner: PersonId, id: string, pasted: string): Promise<string> {
		const attempt = this.#attempts.get(id);
		if (attempt === undefined || attempt.owner !== owner || attempt.until < Date.now()) throw new MailError("state");
		const { client, state, verifier } = attempt;
		const code = google.codeIn(pasted, state);
		// Good once.
		this.#attempts.delete(id);
		const refresh = await google.finish(client, code, verifier);
		return this.connect({ ...attempt, kind: "gmail" }, { kind: "google", client, refresh });
	}
}

async function loginOf(secret: Secret): Promise<Login> {
	if (secret.kind === "password") return { pass: secret.password };
	const { access, expires } = await google.renew(secret.client, secret.refresh);
	return { accessToken: access, expires };
}
export const why = (error: unknown): { kind: "trouble"; trouble: Trouble; tries: Try[] } => ({
	kind: "trouble",
	trouble: troubleOf(error),
	tries: [...triesOf(error)],
});
/** A message by a name that outlives this copy of the mail; `""`: it has none. */
const keyOf = ({ msgid, gid }: Mail): string => msgid || gid;
const named = ({ name, address }: Person): string => name || address;
/** The person's labels: Gmail's own begin with a bar. */
const ownLabels = ({ labels }: Mail): string[] =>
	(JSON.parse(labels) as string[]).filter((label) => !label.startsWith("\\"));
function messageOf({ id, got, who, addr, dest, at, start, shape }: Mail): Message {
	const [to, cc] = JSON.parse(dest) as [Person[], Person[]];
	return {
		...{ id, from: { name: who, address: addr }, to, cc, at, got, start: start.trim() },
		files: (JSON.parse(shape) as Shape).parts
			.filter(({ inside }) => inside !== true)
			// In base64 it takes a third more.
			.map(({ part, name, size }) => ({ part, name, size: Math.round((size * 3) / 4), runs: RUNS.test(name) })),
	};
}
