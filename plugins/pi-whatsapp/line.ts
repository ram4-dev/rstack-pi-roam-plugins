// One person's WhatsApp, as another device of theirs: linked by a QR or a code, followed while Pi runs, and written in
// their copy. It sends only what `send` is given.

import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Line as Status } from "./contract.ts";
import { Copy, isChat, isGroup, LIMITS, phoneOf } from "./copy.ts";
import { Keys } from "./keys.ts";
import { type Trouble, troubleOfCode, WhatsappError } from "./trouble.ts";
import {
	Browsers,
	type Chat,
	type ChatUpdate,
	type Contact,
	defaultReconnectPolicy,
	downloadMediaMessage,
	fetchLatestWaWebVersion,
	makeWASocket,
	proto,
	qrcode,
	toNumber,
	type UserFacingSocketConfig,
	type WAMessage,
	type WASocket,
} from "./vendor/whatsapp-libs.cjs";
import { namesIn, saidIn } from "./words.ts";

/** What tests put in place of WhatsApp: only code already inside the server's process can. */
export type World = {
	readonly socket?: (config: UserFacingSocketConfig) => WASocket;
	readonly download?: (message: WAMessage) => Promise<NodeJS.ReadableStream>;
	readonly provider?: unknown;
	readonly heard?: (error: unknown) => void;
};
const TEST = Symbol.for("ram4.whatsapp.test-world");
export const world = (): World => ((globalThis as Record<symbol, unknown>)[TEST] as World | undefined) ?? {};
export const setWorld = (to: World | undefined): void => {
	(globalThis as Record<symbol, unknown>)[TEST] = to;
};

const none = () => undefined;
/** Baileys' own log would name people and say their words: nobody hears it. */
const QUIET = {
	...{ level: "silent", child: () => QUIET, trace: none, debug: none, info: none, warn: none },
	error: (what: unknown) => world().heard?.(what),
} as NonNullable<UserFacingSocketConfig["logger"]>;
const { Status: Sent } = proto.WebMessageInfo;
/** WhatsApp's marks as the page's: failed, on its way, sent, delivered, read. */
const statusOf = (status: number | null | undefined): number =>
	status === Sent.ERROR ? 0 : Math.min(Math.max(status ?? Sent.PENDING, 1), 4);
const BATCH = 300;
const FILLING_MS = 3 * 60_000;
const SEND_MS = 45_000;
export const VERSION = "0.4.0";
/** WhatsApp Web shows each code for three minutes, or until WhatsApp asks for another. */
export const CODE_MS = 3 * 60_000;
/** WhatsApp ended an unlinked connection at 210 s (seen on 2026-12-24): a code isn't waited for much longer. */
export const HOLD_MS = CODE_MS + 30_000;
/** After too many codes: WhatsApp doesn't say for how long. */
const REST_MS = 30 * 60_000;
/** What WhatsApp answers to a code asked for, that is safe to tell: anything else is only "other". */
const ANSWERS = new Set([400, 401, 403, 404, 405, 406, 409, 429, 500, 501, 503]);
const READY_MS = 25_000;
/** How often a cut is tried again while linking: some five minutes. */
const LINK_TRIES = 12;
type Pending = { readonly code: string; readonly phone: string; readonly at: number };
type Stage = "start" | "connecting" | "qr" | "asking" | "code" | "typed" | "passkey" | "accepted" | "on";
type Heard = { readonly tag: string; readonly attrs: Readonly<Record<string, string>>; readonly content?: unknown };
const breathe = () => new Promise<void>((resolve) => setImmediate(resolve));

export class Line {
	readonly copy: Copy;
	readonly #keys: Keys;
	readonly #changed: () => void;
	#socket: WASocket | undefined;
	#state: Status["state"] = "off";
	#trouble: Trouble | undefined;
	#qr: Status["qr"];
	/** The code asked for: with it the QRs are not shown, and don't end the wait. */
	#pending: Pending | undefined;
	#cut = false;
	#wantsCode = false;
	/** What is known of the last try to link, for `details`. */
	#stage: Stage = "start";
	#end = "";
	#refused = "";
	#asked = false;
	/** No more codes until then. */
	#rest = 0;
	#over: NodeJS.Timeout | undefined;
	/** Told once WhatsApp is ready to give a code, or that it won't. */
	#ready: (() => void)[] = [];
	#me = { id: "", name: "" };
	#filling: NodeJS.Timeout | undefined;
	#version: UserFacingSocketConfig["version"];
	#closed = false;
	/** What comes is written in the order it came. */
	#turn: Promise<unknown> = Promise.resolve();
	readonly #bringing = new Map<string, Promise<void>>();

	constructor(parts: { folder: string; id: string; key: Buffer; changed: () => void }) {
		this.copy = new Copy(parts.folder, parts.id, (error) => world().heard?.(error));
		this.#keys = new Keys(this.copy.db, parts.key);
		this.#changed = parts.changed;
	}
	get status(): Status {
		return {
			state: this.#state,
			...(this.#trouble === undefined ? {} : { trouble: this.#trouble }),
			...(this.#qr === undefined ? {} : { qr: this.#qr }),
			...(this.#pending === undefined || this.#state !== "linking"
				? {}
				: {
						code: {
							...{ text: this.#pending.code, phone: this.#pending.phone },
							...{ until: this.#pending.at + CODE_MS, cut: this.#cut },
						},
					}),
			...(this.#rest > Date.now() ? { rest: this.#rest } : {}),
			...(this.#trouble === undefined ? {} : { details: this.#details() }),
			...{ name: this.#me.name, phone: phoneOf(this.#me.id), unread: this.copy.total() },
			filling: this.#filling !== undefined,
		};
	}
	/** How many chats wait for the person. */
	get waiting(): number {
		return this.copy.waiting();
	}
	/** After Pi started: what a phone let in goes back, and a code still being typed goes on. */
	async resume(): Promise<void> {
		if (letIn(this.#keys.state().creds)) return this.start();
		const pending = this.#keys.pending<Pending>();
		if (pending !== undefined && Date.now() < pending.at + HOLD_MS) {
			this.#pending = pending;
			this.#asked = true;
			return this.start();
		}
		this.#is("stopped", "loggedOut");
	}
	/** Where it got to and how it ended, in words and codes of ours. */
	#details(): string {
		const pending = this.#pending;
		return [
			`whatsapp ${VERSION}`,
			this.#stage,
			...(this.#end === "" ? [] : [`end ${this.#end}`]),
			this.#asked ? `code asked${this.#refused === "" ? "" : `, refused ${this.#refused}`}` : "no code",
			...(pending === undefined ? [] : [`${Math.round((Date.now() - pending.at) / 1_000)}s`]),
		].join(" · ");
	}
	#is(state: Status["state"], trouble?: Trouble): void {
		this.#state = state;
		this.#trouble = trouble;
		if (state !== "linking") this.#qr = undefined;
		this.#changed();
	}
	/** Links by a QR, from the start: a code asked before is of no use. */
	async showQr(): Promise<void> {
		if (this.#state === "on" || this.#state === "waiting") return;
		if (this.#pending === undefined && (this.#state === "linking" || this.#state === "connecting")) return;
		this.#forget();
		this.#asked = false;
		this.#refused = "";
		await this.start(true);
	}
	#forget(): void {
		clearTimeout(this.#over);
		this.#pending = undefined;
		this.#cut = false;
		this.#keys.setPending(undefined);
	}
	/** Whoever waits for WhatsApp to be ready looks at how it is now. */
	#wake(): void {
		for (const go of this.#ready.splice(0)) go();
	}

	/** `fresh`: from the start, with keys of its own. */
	async start(fresh = false): Promise<void> {
		await this.#leave();
		if (this.#closed) return;
		if (fresh) this.#keys.clear();
		const auth = this.#keys.state();
		const linked = letIn(auth.creds);
		const byCode = !linked && (this.#pending !== undefined || this.#wantsCode);
		// A name with no account is of a code nobody waits for any more: from the start again.
		if (!linked && !byCode && auth.creds.me !== undefined) return this.start(true);
		if (!linked) {
			this.copy.empty();
			this.#me = { id: "", name: "" };
		} else {
			this.copy.same(auth.creds.me!.id, auth.creds.me!.lid);
			this.#me = { id: this.copy.is(auth.creds.me!.id), name: auth.creds.me!.name ?? "" };
			this.copy.me = this.#me.id;
			void this.#look();
		}
		this.#stage = "connecting";
		this.#end = "";
		if (this.#pending !== undefined && !linked) {
			// A code already shown stays in sight while its connection comes back.
			this.#cut = true;
			this.#is("linking");
			this.#hold(this.#pending);
		} else this.#is("connecting");
		const socket = (world().socket ?? makeWASocket)({
			auth,
			logger: QUIET,
			...(this.#version === undefined ? {} : { version: this.#version }),
			// As WhatsApp's own app for a computer: that is what the phone gives its history to.
			browser: Browsers.macOS("Desktop"),
			...{ autoConnect: false, syncFullHistory: false, generateHighQualityLinkPreview: false },
			// Baileys ends the connection when its QRs run out, in under three minutes, and the code would die with them.
			...(byCode ? { qrTimeout: HOLD_MS * 2 } : {}),
			// The phone goes on ringing.
			markOnlineOnConnect: false,
			shouldIgnoreJid: (jid) => !isChat(jid) && !jid.endsWith("@call"),
			getMessage: async ({ id, fromMe }) => {
				const raw = this.copy.rawOf(id ?? "", fromMe === true);
				return raw === undefined ? undefined : (proto.WebMessageInfo.decode(raw).message ?? undefined);
			},
			reconnect: (context) => {
				const { statusCode, attempt, initiatedBy } = context;
				if (statusCode === 515) return 0;
				if (troubleOfCode(statusCode, letIn(auth.creds), initiatedBy === "local") !== undefined) return false;
				if (!letIn(auth.creds) && attempt > LINK_TRIES) return false;
				const wait = defaultReconnectPolicy({ ...context, isLoggedIn: true });
				// Half a minute at first; five when it has been long.
				return wait === false || attempt < 10 ? wait : 5 * 60_000;
			},
		});
		this.#socket = socket;
		this.#listen(socket, auth.creds);
		socket.connect().catch(none);
	}
	#listen(socket: WASocket, creds: ReturnType<Keys["state"]>["creds"]): void {
		const { ev } = socket;
		const mine = () => this.#socket === socket && !this.#closed;
		const then = (fn: () => void | Promise<void>) => {
			this.#turn = this.#turn
				.then(async () => {
					if (!mine()) return;
					await fn();
					this.#changed();
				})
				.catch((error: unknown) => world().heard?.(error));
		};
		ev.on("creds.update", (part) => {
			if (!mine()) return;
			Object.assign(creds, part);
			this.#keys.saveCreds(creds);
		});
		// What Baileys doesn't tell while linking.
		const heard = (event: string, fn: (node: Heard) => void) =>
			socket.ws.on(event, (node: Heard) => {
				if (mine() && !letIn(creds)) fn(node);
			});
		heard("CB:notification,type:link_code_companion_reg", ({ content }) => {
			const inside = Array.isArray(content)
				? (content as Heard[]).find(({ tag }) => tag === "link_code_companion_reg")
				: undefined;
			if (inside?.attrs.stage === "primary_hello") this.#stage = "typed";
			// WhatsApp says itself that this code is over.
			if (inside?.attrs.stage === "refresh_code" && this.#pending !== undefined) {
				this.#pending = { ...this.#pending, at: Math.min(this.#pending.at, Date.now() - CODE_MS) };
				this.#keys.setPending(this.#pending);
				this.#changed();
			}
		});
		heard("CB:notification,type:passkey_prologue_request", () => {
			this.#stage = "passkey";
			void this.#stopped("passkey");
		});
		let tries = 0;
		ev.on("connection.update", ({ connection, lastDisconnect, qr, isNewLogin }) => {
			if (!mine()) return;
			if (isNewLogin) this.#stage = "accepted";
			if (qr !== undefined) {
				tries = 0;
				this.#cut = false;
				if (this.#pending !== undefined) this.#stage = "code";
				else {
					this.#stage = "qr";
					if (!this.#wantsCode) {
						this.#qr = squares(qr);
						this.#state = "linking";
						this.#trouble = undefined;
					}
				}
				this.#wake();
				this.#changed();
			}
			if (connection === "open") {
				const me = creds.me;
				if (me !== undefined) {
					this.copy.same(me.id, me.lid);
					this.#me = { id: this.copy.is(me.id), name: me.name ?? me.notify ?? this.#me.name };
					this.copy.me = this.#me.id;
				}
				this.#stage = "on";
				this.copy.settledIn();
				this.#forget();
				this.#is("on");
				void this.#groups(socket);
			}
			if (connection === "close") {
				tries += 1;
				const { error, initiatedBy } = lastDisconnect ?? {};
				void this.#ended(error, letIn(creds), initiatedBy, tries > LINK_TRIES);
			}
		});
		ev.on("messaging-history.set", (history) =>
			then(async () => {
				this.#fill(history.progress ?? 0, history.syncType);
				this.copy.together(() => {
					for (const { lid, pn } of history.lidPnMappings ?? []) this.copy.same(lid, pn);
					for (const contact of history.contacts) this.#contact(contact);
					for (const chat of history.chats) this.#chat(chat, true);
				});
				for (let at = 0; at < history.messages.length; at += BATCH) {
					const some = history.messages.slice(at, at + BATCH);
					this.copy.together(() => {
						for (const message of some) this.#message(message);
					});
					await breathe();
					if (!mine()) return;
				}
				if (history.syncType === proto.HistorySync.HistorySyncType.ON_DEMAND) return;
				const chats = [
					...history.chats.map(({ id }) => id),
					...history.messages.map(({ key }) => key.remoteJid),
				].filter((each) => typeof each === "string");
				this.copy.together(() => this.copy.handedOver(chats));
			}),
		);
		ev.on("messaging-history.status", ({ status }) =>
			then(() => {
				if (status !== "complete" && status !== "paused") return;
				clearTimeout(this.#filling);
				this.#filling = undefined;
				this.copy.trim();
			}),
		);
		ev.on("lid-mapping.update", ({ lid, pn }) => then(() => this.copy.together(() => this.copy.same(lid, pn))));
		for (const event of ["contacts.upsert", "contacts.update"] as const)
			ev.on(event, (contacts: Partial<Contact>[]) =>
				then(() => this.copy.together(() => contacts.forEach((each) => void this.#contact(each)))),
			);
		ev.on("chats.upsert", (chats) => then(() => chats.forEach((each) => void this.#chat(each, false))));
		ev.on("chats.update", (chats) => then(() => chats.forEach((each) => void this.#chat(each, false))));
		ev.on("chats.delete", (chats) => then(() => chats.forEach((each) => void this.copy.drop(each))));
		for (const event of ["groups.upsert", "groups.update"] as const)
			ev.on(event, (groups: { id?: string; subject?: string; announce?: boolean }[]) =>
				then(() => {
					for (const { id, subject } of groups) if (id && subject) this.copy.touch(id, { name: subject });
				}),
			);
		ev.on("messages.upsert", ({ messages }) =>
			then(() =>
				this.copy.together(() => {
					for (const message of messages) {
						this.#message(message);
						// Answered from anywhere, it was read.
						if (message.key.fromMe && saidIn(message.message) !== undefined && message.key.remoteJid)
							this.copy.touch(message.key.remoteJid, { unread: 0 });
					}
				}),
			),
		);
		ev.on("messages.update", (updates) =>
			then(() => {
				for (const { key, update } of updates) this.#update(key, update);
			}),
		);
		ev.on("message-receipt.update", (receipts) =>
			then(() => {
				// In a group: read by someone is what is told.
				for (const { key, receipt } of receipts)
					if (key.fromMe && key.remoteJid && key.id)
						this.copy.status(key.remoteJid, key.id, receipt.readTimestamp ? 4 : receipt.receiptTimestamp ? 3 : 2);
			}),
		);
		ev.on("messages.reaction", (reactions) =>
			then(() => {
				for (const { key, reaction } of reactions) {
					const by = reaction.key;
					if (!key.remoteJid || !key.id) continue;
					const chat = by?.remoteJid ?? key.remoteJid;
					this.copy.react(chat, key.id, this.#sender(by ?? {}), reaction.text ?? "");
					// A thumbs up is an answer too.
					if (by?.fromMe && reaction.text) this.copy.settle(chat, this.copy.at(chat, key.id));
				}
			}),
		);
		ev.on("messages.delete", (gone) =>
			then(() => {
				if ("keys" in gone) {
					for (const { remoteJid, id } of gone.keys) if (remoteJid && id) this.copy.erase(remoteJid, id);
				} else this.copy.erase(gone.jid);
			}),
		);
	}
	async #ended(error: unknown, linked: boolean, by: string | undefined, enough: boolean): Promise<void> {
		const code = codeOf(error);
		world().heard?.(error);
		this.#end = `${code ?? "none"}${by === undefined ? "" : ` ${by}`}`;
		if (code === 515) return this.#is("connecting");
		const trouble = troubleOfCode(code, linked, by === "local") ?? (!linked && enough ? "cutOff" : undefined);
		if (trouble === undefined) {
			if (linked) return this.#is("waiting", "network");
			// A cut while linking: the code stays in sight, and it goes back by itself.
			this.#cut = true;
			if (this.#stage === "asking") this.#wake();
			if (this.#pending === undefined) this.#is("connecting");
			else this.#changed();
			return;
		}
		if (trouble === "outdated" && this.#version === undefined) {
			// WhatsApp retires old versions: once, with the one its page has now.
			const { version, isLatest } = await fetchLatestWaWebVersion({ signal: AbortSignal.timeout(15_000) });
			if (isLatest && !this.#closed) {
				this.#version = version;
				return this.start();
			}
		}
		// The keys are worth nothing any more; the copy goes when it is linked again, maybe to another number.
		if (trouble === "loggedOut") this.#keys.clear();
		if (linked) this.#is("stopped", trouble);
		else await this.#stopped(trouble);
	}
	/** Ends a try to link; `details` still tells how it was. */
	async #stopped(trouble: Trouble): Promise<void> {
		clearTimeout(this.#over);
		// Nothing half made stays: the next try begins with keys of its own.
		this.#keys.clear();
		this.#is("stopped", trouble);
		this.#wake();
		await this.#leave();
	}
	#hold(pending: Pending): void {
		clearTimeout(this.#over);
		this.#over = setTimeout(
			() => {
				if (this.#pending?.code === pending.code && this.#state === "linking") void this.#stopped("codeOver");
			},
			Math.max(pending.at + HOLD_MS - Date.now(), 0),
		).unref();
	}
	#fill(progress: number, type: unknown): void {
		if (type === proto.HistorySync.HistorySyncType.ON_DEMAND) return;
		clearTimeout(this.#filling);
		this.#filling =
			progress >= 100
				? undefined
				: setTimeout(() => {
						this.#filling = undefined;
						this.#changed();
					}, FILLING_MS).unref();
	}
	async #groups(socket: WASocket): Promise<void> {
		try {
			const groups = await socket.groupFetchAllParticipating();
			if (this.#socket !== socket || this.#closed) return;
			const me = new Set([this.#me.id]);
			this.copy.together(() => {
				for (const { id, subject, announce, participants } of Object.values(groups)) {
					const admin = participants.some(
						(each) => each.admin && me.has(this.copy.is(each.phoneNumber ?? each.id)),
					);
					this.copy.touch(id, { name: subject, closed: announce && !admin ? 1 : 0 });
					for (const each of participants) this.copy.same(each.id, each.phoneNumber ?? each.lid);
				}
			});
			this.#changed();
		} catch (error) {
			world().heard?.(error);
		}
	}

	/** The mentions that nobody looked for when they came: before 0.2.0. */
	async #look(): Promise<void> {
		try {
			for (const { chat, raws } of this.copy.unlooked()) {
				await breathe();
				if (this.#closed) return;
				for (const { id, at, raw } of raws)
					if (this.#names(proto.WebMessageInfo.decode(raw).message)) this.copy.name(chat, id, at);
			}
			this.copy.looked();
			this.#changed();
		} catch (error) {
			world().heard?.(error);
		}
	}
	#names(message: proto.IMessage | null | undefined): boolean {
		return namesIn(message).some((each) => this.copy.is(each) === this.#me.id);
	}

	// What comes, written down.

	#sender({
		fromMe,
		participant,
		remoteJid,
	}: {
		fromMe?: boolean | null;
		participant?: string | null;
		remoteJid?: string | null;
	}) {
		return fromMe ? this.#me.id : this.copy.is(participant || remoteJid);
	}
	#contact({ id, lid, phoneNumber, name, notify, verifiedName }: Partial<Contact>): void {
		if (id === undefined) return;
		this.copy.same(id, lid);
		this.copy.same(id, phoneNumber);
		if (isGroup(id)) {
			if (name) this.copy.touch(id, { name });
		} else this.copy.person(id, { name, notify: notify ?? verifiedName });
	}
	/** `whole`: as the phone has it, and not only what changed. */
	#chat(chat: Chat | ChatUpdate, whole: boolean): void {
		const { id, name, unreadCount, archived, pinned, muteEndTime, ephemeralExpiration, readOnly, markedAsUnread } =
			chat;
		if (!id || !isChat(id)) return;
		if (isGroup(id) && name) this.copy.touch(id, { name });
		this.copy.touch(id, {
			archived: typeof archived === "boolean" ? Number(archived) : undefined,
			pinned: pinned === undefined ? undefined : toNumber(pinned),
			// For ever, it says -1; until when, in seconds or in milliseconds.
			muted: muteEndTime === undefined ? undefined : mutedUntil(toNumber(muteEndTime)),
			fades: ephemeralExpiration === undefined ? undefined : (ephemeralExpiration ?? 0),
			closed: whole && readOnly ? 1 : undefined,
		});
		if (typeof unreadCount !== "number") return;
		if (whole) this.copy.touch(id, { unread: unreadCount === 0 && markedAsUnread ? -1 : Math.max(unreadCount, 0) });
		else if (unreadCount > 0) this.copy.more(id, unreadCount);
		else this.copy.touch(id, { unread: unreadCount });
	}
	#message(message: WAMessage): void {
		const { key, message: content, messageTimestamp, messageStubType, status, pushName } = message;
		if (!key.remoteJid || !key.id || !isChat(key.remoteJid)) return;
		if (!isGroup(key.remoteJid)) this.copy.same(key.remoteJid, key.remoteJidAlt);
		else this.copy.same(key.participant, key.participantAlt);
		const sender = this.#sender({ ...key, participant: key.participant || message.participant });
		if (pushName && !key.fromMe) this.copy.person(sender, { notify: pushName });
		const waits = !content && messageStubType === proto.WebMessageInfo.StubType.CIPHERTEXT;
		const said = waits ? ({ kind: "waiting", text: "" } as const) : saidIn(content);
		if (said === undefined) return;
		this.copy.put({
			...{ ...said, chat: key.remoteJid, id: key.id, mine: key.fromMe === true, sender },
			...{ at: toNumber(messageTimestamp) * 1_000, status: key.fromMe ? statusOf(status) : 0 },
			raw: proto.WebMessageInfo.encode(proto.WebMessageInfo.fromObject(message)).finish(),
			named: isGroup(key.remoteJid) && !key.fromMe && this.#names(content),
		});
	}
	#update(key: WAMessage["key"], update: Partial<WAMessage>): void {
		const { remoteJid, id, fromMe } = key;
		if (!remoteJid || !id) return;
		if (update.message === null && update.messageStubType === proto.WebMessageInfo.StubType.REVOKE) {
			this.copy.revoke(remoteJid, id);
			return;
		}
		const edited = update.message?.editedMessage?.message;
		if (edited) {
			const said = saidIn(edited);
			if (said !== undefined) this.copy.edit(remoteJid, id, this.#sender(key), said);
			return;
		}
		// What couldn't be read at first, sent again by the phone.
		if (update.message)
			this.#message({ ...update, key, messageTimestamp: update.messageTimestamp ?? Date.now() / 1_000 });
		if (typeof update.status !== "number") return;
		if (fromMe) {
			if (update.status === Sent.ERROR) this.copy.failed(remoteJid, id);
			else this.copy.status(remoteJid, id, statusOf(update.status));
		} else if (update.status >= Sent.READ) this.copy.touch(remoteJid, { unread: 0 });
	}

	// What the person does.

	#open(): WASocket {
		if (this.#socket === undefined || this.#state !== "on") throw new WhatsappError("network");
		return this.#socket;
	}
	/** A code for `digits`, on a connection that lasts as long as it does. Asked again, another in its place. */
	async requestCode(digits: string): Promise<void> {
		if (this.#state === "on" || this.#state === "waiting" || this.#wantsCode) throw new WhatsappError("busy");
		if (this.#rest > Date.now()) throw new WhatsappError("tooMany");
		if (/^54(?!9\d{10}$)/.test(digits)) throw new WhatsappError("phone");
		this.#asked = true;
		this.#refused = "";
		this.#wantsCode = true;
		let asking = false;
		try {
			if (this.#pending === undefined || this.#state !== "linking" || this.#cut) {
				this.#forget();
				const ready = new Promise<void>((resolve) => this.#ready.push(resolve));
				await this.start(true);
				await within(READY_MS, ready).catch(none);
			}
			const socket = this.#socket;
			if (socket === undefined || this.#stage === "connecting") throw new WhatsappError(this.#trouble ?? "cutOff");
			this.#stage = "asking";
			asking = true;
			const broken = new Promise<void>((resolve) => this.#ready.push(resolve)).then(() => {
				throw new WhatsappError(this.#trouble ?? "cutOff");
			});
			const code = await within(READY_MS, Promise.race([socket.requestPairingCode(digits), broken]));
			if (this.#socket !== socket) throw new WhatsappError(this.#trouble ?? "cutOff");
			this.#pending = { code, phone: digits, at: Date.now() };
			this.#keys.setPending(this.#pending);
			this.#stage = "code";
			this.#hold(this.#pending);
			this.#is("linking");
		} catch (error) {
			world().heard?.(error);
			if (this.#closed) throw new WhatsappError("network");
			// What WhatsApp answered, when it did: Baileys puts its code in `data`.
			const { data } = (error ?? {}) as { data?: unknown };
			const answered = typeof data === "number" ? data : undefined;
			if (answered !== undefined) this.#refused = ANSWERS.has(answered) ? String(answered) : "other";
			if (answered === 429) this.#rest = Date.now() + REST_MS;
			const trouble =
				answered === 429
					? "tooMany"
					: answered !== undefined
						? "codeRefused"
						: error instanceof WhatsappError && error.trouble !== "unsure"
							? error.trouble
							: asking && (error instanceof WhatsappError || codeOf(error) === 408)
								? "codeLate"
								: "cutOff";
			this.#pending = undefined;
			await this.#stopped(trouble);
			throw new WhatsappError(trouble);
		} finally {
			this.#wantsCode = false;
		}
	}
	async send(chat: string, text: string, quote: string | undefined): Promise<string> {
		const socket = this.#open();
		const about = this.copy.about(chat);
		if (about === undefined) throw new WhatsappError("gone");
		const raw = quote === undefined ? undefined : this.copy.raw(chat, quote);
		if (quote !== undefined && raw === undefined) throw new WhatsappError("gone");
		// Answered, it was read: told only now, and only once the answer went.
		const unread = this.#unreadOf(chat);
		const quoted = raw === undefined ? undefined : (proto.WebMessageInfo.decode(raw) as WAMessage);
		try {
			const sent = await within(
				SEND_MS,
				socket.sendMessage(
					this.copy.is(chat),
					{ text, linkPreview: null },
					{
						...(quoted === undefined ? {} : { quoted }),
						...(about.fades > 0 ? { ephemeralExpiration: about.fades } : {}),
					},
				),
			);
			if (sent?.key.id === undefined || sent.key.id === null) throw new WhatsappError("unsure");
			this.copy.together(() => {
				this.#message(sent);
				this.copy.touch(chat, { unread: 0 });
			});
			this.#changed();
			void this.#tell(chat, unread);
			return sent.key.id;
		} catch (error) {
			world().heard?.(error);
			// It may have gone or not: never sent again by itself, or it would be there twice.
			throw new WhatsappError("unsure");
		}
	}
	/**
	 * The person says they read it, and nobody else says it for them. Told to WhatsApp as any of its apps does: their
	 * privacy there says whether the other one sees it.
	 */
	async read(chat: string): Promise<void> {
		if (this.copy.unread(chat) === 0 || this.#state !== "on") return;
		const unread = this.#unreadOf(chat);
		this.copy.touch(chat, { unread: 0 });
		this.#changed();
		await this.#tell(chat, unread);
	}
	/** What isn't read of a chat, to say later that it is; `undefined`: the person marked it by hand. */
	#unreadOf(chat: string): WAMessage["key"][] | undefined {
		const unread = this.copy.unread(chat);
		if (unread < 0) return undefined;
		return this.copy
			.newest(chat, Math.min(unread, 100), true)
			.map((id) => this.copy.raw(chat, id))
			.filter((raw) => raw !== undefined)
			.map((raw) => proto.WebMessageInfo.decode(raw).key!) as WAMessage["key"][];
	}
	async #tell(chat: string, unread: WAMessage["key"][] | undefined): Promise<void> {
		try {
			const socket = this.#open();
			if (unread === undefined) {
				const last = this.#last(chat);
				if (last !== undefined)
					await socket.chatModify({ markRead: true, lastMessages: [last] }, this.copy.is(chat));
			} else if (unread.length > 0) await socket.readMessages(unread);
		} catch (error) {
			world().heard?.(error);
		}
	}
	#last(chat: string): Pick<WAMessage, "key" | "messageTimestamp"> | undefined {
		const [id] = this.copy.newest(chat, 1);
		const raw = id === undefined ? undefined : this.copy.raw(chat, id);
		if (raw === undefined) return undefined;
		const { key, messageTimestamp } = proto.WebMessageInfo.decode(raw);
		return { key: key as WAMessage["key"], messageTimestamp: messageTimestamp! };
	}
	/** Here only once WhatsApp has it: the phone and this never say different things. */
	async #modify(chat: string, change: Parameters<WASocket["chatModify"]>[0], here: () => void): Promise<void> {
		const socket = this.#open();
		if (this.copy.about(chat) === undefined) throw new WhatsappError("gone");
		try {
			await within(SEND_MS, socket.chatModify(change, this.copy.is(chat)));
		} catch (error) {
			world().heard?.(error);
			throw new WhatsappError("network");
		}
		here();
		this.#changed();
	}
	async archive(chat: string, on: boolean): Promise<void> {
		const last = this.#last(chat);
		if (last === undefined) throw new WhatsappError("nothing");
		await this.#modify(chat, { archive: on, lastMessages: [last] }, () =>
			this.copy.touch(chat, { archived: on ? 1 : 0 }),
		);
	}
	/** `until`: in milliseconds; -1: for ever; 0: not any more. */
	async mute(chat: string, until: number): Promise<void> {
		await this.#modify(chat, { mute: until === 0 ? null : until }, () =>
			this.copy.touch(chat, { muted: mutedUntil(until) }),
		);
	}
	/** Only here: WhatsApp has nothing like it. */
	settle(chat: string, done: boolean): void {
		if (this.copy.about(chat) === undefined) throw new WhatsappError("gone");
		this.copy.settle(chat, done ? this.copy.at(chat) : 0);
		this.#changed();
	}
	async older(chat: string): Promise<void> {
		const socket = this.#open();
		const oldest = this.copy.oldest(chat);
		const raw = oldest === undefined ? undefined : this.copy.raw(chat, oldest.id);
		if (oldest === undefined || raw === undefined) throw new WhatsappError("nothing");
		try {
			await socket.fetchMessageHistory(50, proto.WebMessageInfo.decode(raw).key!, oldest.at);
		} catch (error) {
			world().heard?.(error);
			throw new WhatsappError("network");
		}
	}
	/** Brings a file here, once however many ask. */
	async file(chat: string, id: string): Promise<void> {
		if (this.copy.file(chat, id) !== undefined) return;
		const path = this.copy.path(chat, id);
		const before = this.#bringing.get(path);
		if (before !== undefined) return before;
		const raw = this.copy.raw(chat, id);
		const about = this.copy.fileOf(chat, id);
		if (raw === undefined || about === undefined) throw new WhatsappError("gone");
		if (about.size > LIMITS.file) throw new WhatsappError("tooBig");
		const message = proto.WebMessageInfo.decode(raw) as WAMessage;
		const bring = async () => {
			const part = `${path}.part`;
			try {
				const socket = this.#open();
				const stream = await (world().download?.(message) ??
					downloadMediaMessage(
						message,
						"stream",
						{},
						{ logger: QUIET, reuploadRequest: socket.updateMediaMessage },
					));
				let size = 0;
				const measured = new Transform({
					transform(chunk: Buffer, _encoding, done) {
						size += chunk.length;
						// What it said of its size may not be so.
						done(size > LIMITS.file ? new WhatsappError("tooBig") : null, chunk);
					},
				});
				await pipeline(stream, measured, createWriteStream(part, { mode: 0o600 }), {
					signal: AbortSignal.timeout(5 * 60_000),
				});
				this.copy.keep(part, chat, id);
			} catch (error) {
				world().heard?.(error);
				await rm(part, { force: true });
				throw error instanceof WhatsappError ? error : new WhatsappError("media");
			} finally {
				this.#bringing.delete(path);
			}
		};
		const bringing = bring();
		this.#bringing.set(path, bringing);
		return bringing;
	}
	async #leave(): Promise<void> {
		const socket = this.#socket;
		this.#socket = undefined;
		await socket?.destroy().catch(none);
		await this.#turn;
	}
	/** Takes this device out of the phone's list, if it can be told now. */
	async logout(): Promise<void> {
		if (this.#state === "on") await within(10_000, this.#socket!.logout()).catch(none);
	}
	async stop(): Promise<void> {
		this.#closed = true;
		clearTimeout(this.#filling);
		clearTimeout(this.#over);
		this.#wake();
		await this.#leave();
		await Promise.allSettled(this.#bringing.values());
		try {
			this.copy.looked();
		} catch (error) {
			world().heard?.(error);
		}
		this.copy.close();
	}
}

/** Whether a phone let this device in. */
const letIn = ({ me, account }: ReturnType<Keys["state"]>["creds"]): boolean =>
	me !== undefined && account !== undefined;
const codeOf = (error: unknown): number | undefined => {
	const code = (error as { output?: { statusCode?: unknown } } | undefined)?.output?.statusCode;
	return typeof code === "number" ? code : undefined;
};
const mutedUntil = (until: number): number =>
	until < 0 ? Number.MAX_SAFE_INTEGER : until > 0 && until < 1e11 ? until * 1_000 : until;
function within<T>(ms: number, promise: Promise<T>): Promise<T> {
	let timer: NodeJS.Timeout;
	return Promise.race([
		promise,
		new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(new WhatsappError("unsure")), ms);
		}),
	]).finally(() => clearTimeout(timer));
}
/** A QR as one path of squares: the page draws it, and brings no library for it. */
function squares(text: string): NonNullable<Status["qr"]> {
	const made = qrcode(0, "L");
	made.addData(text);
	made.make();
	const size = made.getModuleCount();
	let path = "";
	for (let y = 0; y < size; y += 1)
		for (let x = 0; x < size; x += 1) if (made.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
	return { size, path };
}
