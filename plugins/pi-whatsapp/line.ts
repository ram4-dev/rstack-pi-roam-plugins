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
import { saidIn } from "./words.ts";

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
const breathe = () => new Promise<void>((resolve) => setImmediate(resolve));

export class Line {
	readonly copy: Copy;
	readonly #keys: Keys;
	readonly #changed: () => void;
	#socket: WASocket | undefined;
	#state: Status["state"] = "off";
	#trouble: Trouble | undefined;
	#qr: Status["qr"];
	#code: string | undefined;
	#me = { id: "", name: "" };
	#filling: NodeJS.Timeout | undefined;
	#version: UserFacingSocketConfig["version"];
	#closed = false;
	/** What comes is written in the order it came. */
	#turn: Promise<unknown> = Promise.resolve();
	readonly #bringing = new Map<string, Promise<void>>();

	constructor(parts: { folder: string; id: string; key: Buffer; changed: () => void }) {
		this.copy = new Copy(parts.folder, parts.id);
		this.#keys = new Keys(this.copy.db, parts.key);
		this.#changed = parts.changed;
	}
	get status(): Status {
		return {
			state: this.#state,
			...(this.#trouble === undefined ? {} : { trouble: this.#trouble }),
			...(this.#qr === undefined ? {} : { qr: this.#qr }),
			...(this.#code === undefined ? {} : { code: this.#code }),
			...{ name: this.#me.name, phone: phoneOf(this.#me.id), unread: this.copy.total() },
			filling: this.#filling !== undefined,
		};
	}
	/** After Pi started: only what a phone let in goes back; anything else waits for its person. */
	async resume(): Promise<void> {
		if (letIn(this.#keys.state().creds)) return this.start();
		this.#is("stopped", "loggedOut");
	}
	#is(state: Status["state"], trouble?: Trouble): void {
		this.#state = state;
		this.#trouble = trouble;
		if (state !== "linking") {
			this.#qr = undefined;
			this.#code = undefined;
		}
		this.#changed();
	}

	/** `fresh`: from the start, with keys of its own. */
	async start(fresh = false): Promise<void> {
		await this.#leave();
		if (this.#closed) return;
		if (fresh) this.#keys.clear();
		const auth = this.#keys.state();
		const linked = letIn(auth.creds);
		// A code that was never typed leaves a name with no account: from the start again.
		if (!linked && auth.creds.me !== undefined) return this.start(true);
		if (!linked) {
			this.copy.empty();
			this.#me = { id: "", name: "" };
		} else this.#me = { id: this.copy.is(auth.creds.me!.id), name: auth.creds.me!.name ?? "" };
		this.#is("connecting");
		const socket = (world().socket ?? makeWASocket)({
			auth,
			logger: QUIET,
			...(this.#version === undefined ? {} : { version: this.#version }),
			// As WhatsApp's own app for a computer: that is what the phone gives its history to.
			browser: Browsers.macOS("Desktop"),
			...{ autoConnect: false, syncFullHistory: false, generateHighQualityLinkPreview: false },
			// The phone goes on ringing.
			markOnlineOnConnect: false,
			shouldIgnoreJid: (jid) => !isChat(jid) && !jid.endsWith("@call"),
			getMessage: async ({ id, fromMe }) => {
				const raw = this.copy.rawOf(id ?? "", fromMe === true);
				return raw === undefined ? undefined : (proto.WebMessageInfo.decode(raw).message ?? undefined);
			},
			reconnect: (context) => {
				const { statusCode, attempt } = context;
				if (statusCode === 515) return 0;
				if (troubleOfCode(statusCode, letIn(auth.creds)) !== undefined) return false;
				const wait = defaultReconnectPolicy(context);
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
		ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
			if (!mine()) return;
			if (qr !== undefined) {
				this.#qr = squares(qr);
				this.#state = "linking";
				this.#trouble = undefined;
				this.#changed();
			}
			if (connection === "open") {
				const me = creds.me;
				if (me !== undefined) {
					this.copy.same(me.id, me.lid);
					this.#me = { id: this.copy.is(me.id), name: me.name ?? me.notify ?? this.#me.name };
				}
				this.#is("on");
				void this.#groups(socket);
			}
			if (connection === "close") void this.#ended(lastDisconnect?.error, letIn(creds));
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
					this.copy.react(by?.remoteJid ?? key.remoteJid, key.id, this.#sender(by ?? {}), reaction.text ?? "");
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
	async #ended(error: unknown, linked: boolean): Promise<void> {
		const code = (error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
		world().heard?.(error);
		if (code === 515) return this.#is("connecting");
		const trouble = troubleOfCode(code, linked);
		if (trouble === undefined) return this.#is("waiting", "network");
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
		this.#is("stopped", trouble);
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
	async requestCode(phone: string): Promise<void> {
		const digits = phone.replace(/\D/g, "").replace(/^00/, "");
		if (digits.length < 8 || digits.length > 15) throw new WhatsappError("phone");
		if (this.#socket === undefined || this.#state !== "linking") throw new WhatsappError("network");
		try {
			this.#code = await this.#socket.requestPairingCode(digits);
		} catch (error) {
			world().heard?.(error);
			throw new WhatsappError("phone");
		}
		this.#changed();
	}
	async send(chat: string, text: string, quote: string | undefined): Promise<string> {
		const socket = this.#open();
		const about = this.copy.about(chat);
		if (about === undefined) throw new WhatsappError("gone");
		const raw = quote === undefined ? undefined : this.copy.raw(chat, quote);
		if (quote !== undefined && raw === undefined) throw new WhatsappError("gone");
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
			return sent.key.id;
		} catch (error) {
			world().heard?.(error);
			// It may have gone or not: never sent again by itself, or it would be there twice.
			throw new WhatsappError("unsure");
		}
	}
	/** Told to WhatsApp as any of its apps does: the person's privacy there says whether the other one sees it. */
	async read(chat: string): Promise<void> {
		const unread = this.copy.unread(chat);
		if (unread === 0 || this.#state !== "on") return;
		const socket = this.#open();
		this.copy.touch(chat, { unread: 0 });
		this.#changed();
		const keysOf = (ids: string[]) =>
			ids
				.map((id) => this.copy.raw(chat, id))
				.filter((raw) => raw !== undefined)
				.map((raw) => proto.WebMessageInfo.decode(raw));
		try {
			if (unread > 0) {
				const keys = keysOf(this.copy.newest(chat, Math.min(unread, 100), true)).map(({ key }) => key!);
				if (keys.length > 0) await socket.readMessages(keys);
			} else {
				const [last] = keysOf(this.copy.newest(chat, 1));
				if (last === undefined) return;
				await socket.chatModify(
					{ markRead: true, lastMessages: [{ key: last.key!, messageTimestamp: last.messageTimestamp! }] },
					this.copy.is(chat),
				);
			}
		} catch (error) {
			world().heard?.(error);
		}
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
		await this.#leave();
		await Promise.allSettled(this.#bringing.values());
		this.copy.close();
	}
}

/** Whether a phone let this device in. */
const letIn = ({ me, account }: ReturnType<Keys["state"]>["creds"]): boolean =>
	me !== undefined && account !== undefined;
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
