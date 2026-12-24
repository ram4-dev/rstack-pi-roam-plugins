// A real Pi with this plugin, and in WhatsApp's place one on this machine: invented people, and no network.
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type IdOf,
	idOf,
	type PiRoamPrincipal,
	ThingsList,
	until,
	type Watchable,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { owner as machineOwner, type PagePerson, type TestServer, within } from "@earendil-works/pi-roam/v1/testing";
import { DeskKind, type Line } from "../contract.ts";
import { setWorld, type World } from "../line.ts";
import {
	initAuthCreds,
	proto,
	type UserFacingSocketConfig,
	type WAMessage,
	type WASocket,
} from "../vendor/whatsapp-libs.cjs";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
export type Root = Ctx<PiRoamPrincipal>;
export const PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
	"base64",
);
export const ME = "5491100000000@s.whatsapp.net";
export const ANA = "5491100000001@s.whatsapp.net";
export const BRUNO = "5491100000002@s.whatsapp.net";
export const GROUP = "120363000000000001@g.us";
/** What a phone would give for keys, easy to look for in a disk. */
export const SECRET = "clave-secreta-de-prueba";

let ids = 0;
export function message(
	from: string,
	content: proto.IMessage | string,
	more: Partial<WAMessage> & { who?: string; mine?: boolean; id?: string; ago?: number; alt?: string } = {},
): WAMessage {
	const { who, mine = false, id = `ID${++ids}`, ago = 0, alt, ...rest } = more;
	return {
		key: {
			...{ remoteJid: from, fromMe: mine, id },
			...(who === undefined ? {} : { participant: who }),
			...(alt === undefined ? {} : { remoteJidAlt: alt }),
		},
		message: typeof content === "string" ? { conversation: content } : content,
		messageTimestamp: Math.floor(Date.now() / 1_000) - ago,
		...rest,
	} as WAMessage;
}

export function outside(more: Partial<World> = {}) {
	const heard: string[] = [];
	const sent: { to: string; text: string; quoted?: string }[] = [];
	const read: string[] = [];
	const changed: { chat: string; what: Record<string, unknown> }[] = [];
	const state = {
		config: undefined as UserFacingSocketConfig | undefined,
		ev: new EventEmitter(),
		sockets: 0,
		ws: new EventEmitter(),
		/** What WhatsApp answers to a code asked for; nothing: it gives one. */
		answers: undefined as number | "nothing" | undefined,
		asked: [] as string[],
		/** Whether a new connection gets as far as its QR. */
		reaches: true,
		loggedOut: 0,
		older: [] as unknown[],
		files: 0,
		/** What sending does, instead of going. */
		fails: undefined as (() => Promise<never>) | undefined,
	};
	const emit = async (event: string, what: unknown) => {
		state.ev.emit(event, what);
		await new Promise((resolve) => setTimeout(resolve, 5));
	};
	const socket = (config: UserFacingSocketConfig): WASocket => {
		const ev = new EventEmitter();
		state.config = config;
		state.ev = ev;
		const ws = new EventEmitter();
		state.ws = ws;
		state.sockets += 1;
		const { creds } = config.auth;
		return {
			ev,
			ws,
			connect: async () => {
				ev.emit("connection.update", { connection: "connecting" });
				if (!state.reaches) return;
				if (creds.account === undefined) ev.emit("connection.update", { qr: "2@codigo,de,prueba,1234567890" });
				else ev.emit("connection.update", { connection: "open" });
			},
			destroy: async () => undefined,
			logout: async () => {
				state.loggedOut += 1;
			},
			// As Baileys: the name and the code are written before it is known, and taken back when it is refused.
			requestPairingCode: async (phone: string) => {
				state.asked.push(phone);
				const pairingCode = `ABCD123${state.asked.length}`;
				ev.emit("creds.update", { me: { id: `${phone}@s.whatsapp.net`, name: "~" }, pairingCode });
				if (state.answers === "nothing") return new Promise<never>(() => undefined);
				if (state.answers === undefined) return pairingCode;
				ev.emit("creds.update", { me: undefined, pairingCode: undefined });
				const error = { data: state.answers, output: { statusCode: 500 } };
				throw Object.assign(new Error(`no code for ${phone}`), error);
			},
			groupFetchAllParticipating: async () => ({
				[GROUP]: { id: GROUP, subject: "Asado del sábado", participants: [], announce: false },
			}),
			sendMessage: async (to: string, { text }: { text: string }, options: { quoted?: WAMessage } = {}) => {
				if (state.fails !== undefined) await state.fails();
				const quoted = options.quoted?.key.id;
				sent.push({ to, text, ...(quoted ? { quoted } : {}) });
				return message(to, text, { mine: true, id: `MIO${sent.length}`, status: 1 });
			},
			readMessages: async (keys: { id: string }[]) => void read.push(...keys.map(({ id }) => id)),
			chatModify: async (what: Record<string, unknown>, chat: string) => {
				if (state.fails !== undefined) await state.fails();
				changed.push({ chat, what });
			},
			fetchMessageHistory: async (...args: unknown[]) => void state.older.push(args),
			updateMediaMessage: async (one: WAMessage) => one,
		} as unknown as WASocket;
	};
	setWorld({
		socket,
		download: async () => {
			state.files += 1;
			return Readable.from([PNG]);
		},
		heard: (error) => heard.push(String((error as Error)?.stack ?? error)),
		...more,
	});
	return {
		...{ state, sent, read, changed, heard, emit },
		/** The phone scans it. */
		scan: async () => {
			const account = { details: Buffer.from(SECRET), deviceSignature: Buffer.from("x") };
			const me = { id: ME.replace("@", ":7@"), name: "Nadie de Prueba" };
			await emit("creds.update", { me, account, advSecretKey: SECRET });
			await emit("connection.update", { connection: "open" });
		},
		notify: async (type: string, stage?: string) => {
			const content = stage === undefined ? [] : [{ tag: "link_code_companion_reg", attrs: { stage } }];
			state.ws.emit(`CB:notification,type:${type}`, { tag: "notification", attrs: { type }, content });
			await new Promise((resolve) => setTimeout(resolve, 5));
		},
		close: (statusCode: number, initiatedBy = "transport") =>
			emit("connection.update", {
				connection: "close",
				lastDisconnect: {
					initiatedBy,
					error: Object.assign(new Error("closed"), { output: { statusCode } }),
					date: new Date(),
				},
			}),
		arrive: (...messages: WAMessage[]) => {
			state.ev.emit("messages.upsert", { messages, type: "notify" });
			const others = messages.filter(({ key }) => !key.fromMe);
			for (const { key } of others) state.ev.emit("chats.update", [{ id: key.remoteJid, unreadCount: 1 }]);
			return new Promise((resolve) => setTimeout(resolve, 20));
		},
		end: () => setWorld(undefined),
	};
}
export type Outside = ReturnType<typeof outside>;
/** The chats a phone hands over at first. */
export const HISTORY = () => ({
	...{ progress: 100, syncType: proto.HistorySync.HistorySyncType.INITIAL_BOOTSTRAP },
	lidPnMappings: [{ lid: "777@lid", pn: ANA }],
	contacts: [
		{ id: ANA, name: "Ana Ríos" },
		{ id: BRUNO, notify: "Bruno" },
		{ id: GROUP, name: "Asado del sábado" },
	],
	chats: [
		{ id: ANA, unreadCount: 1, conversationTimestamp: 1 },
		{ id: BRUNO, unreadCount: 0, archived: true },
		{ id: GROUP, name: "Asado del sábado", unreadCount: 2, muteEndTime: -1 },
	],
	messages: [
		message(ANA, "¿Me pasás el presupuesto de Córdoba?", { ago: 300, id: "ANA1" }),
		message(ANA, "Mañana lo tenés", { ago: 600, mine: true, id: "YO1", status: 4 }),
		message(BRUNO, "Dale, gracias", { ago: 90_000, id: "BRU1" }),
		message(GROUP, "Yo llevo el carbón", { ago: 200, who: BRUNO, id: "G1" }),
		message(GROUP, "¿Quién compra el pan?", { ago: 100, who: "777@lid", id: "G2" }),
	],
});
export const creds = initAuthCreds;

/** `Kind`: the desk as another version of this plugin has it. */
export async function inside(server: TestServer, Kind: typeof DeskKind = DeskKind) {
	const asServer = <T>(fn: (ctx: Root) => Promise<T>) => server.host.root(fn, context);
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const desk = await asServer(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: pi, kind: DeskKind.name, from: "" });
		const { rows } = await until(list, (now) => now.rows.length > 0, within("the desk", ctx));
		return idOf(DeskKind, rows[0]!)! as IdOf<typeof DeskKind>;
	});
	const owner = await machineOwner(server, context);
	const holding = async <T>(
		who: PagePerson,
		workspace: WorkspaceId,
		fn: (held: ReturnType<typeof tick>, ctx: Root) => Promise<T>,
	): Promise<T> =>
		(await server.client(who, context)).root(async (ctx) => {
			const held = await ctx.get(Kind.contract, { workspace, thing: desk });
			try {
				return await fn(tick(held), ctx);
			} finally {
				held.release();
			}
		}, context);
	const tick = (held: unknown) => ({
		read: withTicks(held as never, "read" as never) as never as Reader,
		connect: withTicks(held as never, "connect" as never) as never as Connecter | undefined,
	});
	const mine = (ready: (line: Line) => boolean, what: string, who = owner) =>
		holding(who, pi, async ({ read }, ctx) =>
			until(
				read.mine as unknown as Watchable<{ ready: boolean; line: Line }>,
				(now) => now.ready && ready(now.line),
				within(what, ctx),
			),
		);
	return {
		...{ pi, desk, owner, asServer, holding, mine },
		read: <T>(fn: (read: Reader, ctx: Root) => Promise<T>, who = owner) =>
			holding(who, pi, ({ read }, ctx) => fn(read, ctx)),
		connect: <T>(fn: (connect: Connecter, ctx: Root) => Promise<T>) =>
			holding(owner, pi, ({ connect }, ctx) => fn(connect!, ctx)),
	};
}
type Reader = NonNullable<ReturnType<typeof readerOf>>;
type Connecter = NonNullable<ReturnType<typeof connecterOf>>;
/** Only for their types. */
const heldOf = (ctx: Root) => ctx.get(DeskKind.contract, {} as never);
const readerOf = (held: Awaited<ReturnType<typeof heldOf>>) => withTicks(held, "read");
const connecterOf = (held: Awaited<ReturnType<typeof heldOf>>) => withTicks(held, "connect");
