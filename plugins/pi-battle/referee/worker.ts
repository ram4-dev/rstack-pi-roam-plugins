// The referee on Cloudflare: one Durable Object for everybody. One is enough, and it can't cost: awake all day it takes
// 86,400 s x 0.128 GB = 11,060 GB-s, and the free plan gives 13,000. It keeps nothing about anybody but the battles going
// on, and writes no log.
import { DurableObject } from "cloudflare:workers";
import { type Counted, type Day, OLDEST_MS, Referee } from "./referee.ts";

type Env = {
	REFEREE: DurableObjectNamespace<BattleReferee>;
	/** How often one address may connect. */
	DOOR: RateLimit;
	BATTLES_PER_DAY: string;
	CONNECTIONS: string;
	CONNECTIONS_PER_ADDRESS: string;
	BATTLES_PER_ADDRESS: string;
};
const ADDRESS = "x-battle-address";
const HOST = "x-battle-host";

const said = (status: number, text: string) => new Response(`${text}\n`, { status });

/** Whose it is: an IPv6 house has as many addresses as it wants, so its network stands for all. */
function networkOf(address: string): string {
	if (!address.includes(":")) return address;
	const [start = "", end] = address.split("::");
	const head = start.split(":");
	const tail = end === undefined || end === "" ? [] : end.split(":");
	const whole = end === undefined ? head : [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail];
	return whole.slice(0, 4).join(":");
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const { pathname, host } = new URL(request.url);
		if (pathname === "/") return said(200, "pi-battle referee");
		if (pathname !== "/v1") return said(404, "not found");
		// A Pi's server says no origin. A web page always does, and has nothing to do here.
		if (request.headers.has("origin")) return said(403, "not from a web page");
		if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return said(426, "a WebSocket only");
		const network = networkOf(request.headers.get("cf-connecting-ip") ?? "");
		const { success } = await env.DOOR.limit({ key: network });
		if (!success) return said(429, "too many connections");
		const headers = new Headers({ upgrade: "websocket", [ADDRESS]: network, [HOST]: host });
		return env.REFEREE.getByName("one").fetch(new Request("https://referee/", { headers }));
	},
} satisfies ExportedHandler<Env>;

export class BattleReferee extends DurableObject<Env> {
	#referee: Referee | undefined;

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		ctx.storage.sql.exec(
			"CREATE TABLE IF NOT EXISTS battles (id TEXT PRIMARY KEY, body TEXT NOT NULL) WITHOUT ROWID",
		);
		// One row: only today's count, and the salt that goes with it.
		ctx.storage.sql.exec(
			"CREATE TABLE IF NOT EXISTS today (one INTEGER PRIMARY KEY, day TEXT NOT NULL, salt TEXT NOT NULL, battles INTEGER NOT NULL)",
		);
		ctx.storage.sql.exec(
			"CREATE TABLE IF NOT EXISTS addresses (print TEXT PRIMARY KEY, spent INTEGER NOT NULL, begun INTEGER NOT NULL) WITHOUT ROWID",
		);
	}

	#start(): Referee {
		const { sql } = this.ctx.storage;
		return new Referee(
			{
				now: Date.now,
				random: () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32,
				put: (id, body) => {
					sql.exec("INSERT OR REPLACE INTO battles VALUES (?, ?)", id, body);
					this.#cleanLater();
				},
				drop: (id) => void sql.exec("DELETE FROM battles WHERE id = ?", id),
				putDay: ({ day, salt, battles }, isNew) => {
					if (isNew) sql.exec("DELETE FROM addresses");
					sql.exec("INSERT OR REPLACE INTO today VALUES (1, ?, ?, ?)", day, salt, battles);
					this.#cleanLater();
				},
				putAddress: (print, { spent, begun }) =>
					void sql.exec("INSERT OR REPLACE INTO addresses VALUES (?, ?, ?)", print, spent, begun),
				limits: {
					battles: Number(this.env.BATTLES_PER_DAY),
					connections: Number(this.env.CONNECTIONS),
					perAddress: Number(this.env.CONNECTIONS_PER_ADDRESS),
					battlesPerAddress: Number(this.env.BATTLES_PER_ADDRESS),
				},
			},
			{
				battles: sql
					.exec<{ body: string }>("SELECT body FROM battles")
					.toArray()
					.map(({ body }) => body),
				day: sql.exec<Day>("SELECT day, salt, battles FROM today").toArray()[0],
				addresses: sql.exec<Counted & { print: string }>("SELECT print, spent, begun FROM addresses").toArray(),
			},
		);
	}

	override async fetch(request: Request): Promise<Response> {
		if (this.#referee === undefined) this.#referee = this.#start();
		const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
		// Not the kind that hibernates: who looks and who asks whom is only in memory.
		server.accept();
		const { headers } = request;
		const line = this.#referee.connect(server, headers.get(ADDRESS) ?? "", headers.get(HOST) ?? "");
		server.addEventListener("message", ({ data }) => line?.message(data));
		server.addEventListener("close", () => line?.closed());
		server.addEventListener("error", () => line?.closed());
		return new Response(null, { status: 101, webSocket: client });
	}

	/** If nobody else comes, nobody is here to drop what was left, nor yesterday's salt: then this does. */
	#cleanLater(): void {
		this.ctx.storage
			.getAlarm()
			.then((at) => (at === null ? this.ctx.storage.setAlarm(Date.now() + OLDEST_MS) : undefined))
			.catch(() => undefined);
	}
	override async alarm(): Promise<void> {
		const { sql } = this.ctx.storage;
		for (const { id, body } of sql.exec<{ id: string; body: string }>("SELECT id, body FROM battles").toArray())
			if ((JSON.parse(body) as { at: number }).at + OLDEST_MS <= Date.now() + 1000)
				sql.exec("DELETE FROM battles WHERE id = ?", id);
		const today = new Date().toISOString().slice(0, 10);
		// Whoever is awake begins the new day by itself; asleep, there is nobody to.
		if (sql.exec("SELECT one FROM today WHERE day <> ?", today).toArray().length > 0) {
			sql.exec("DELETE FROM addresses");
			sql.exec("DELETE FROM today WHERE day <> ?", today);
		}
		const isLeft = ["battles", "today"].some(
			(name) => sql.exec(`SELECT 1 FROM ${name} LIMIT 1`).toArray().length > 0,
		);
		if (isLeft) await this.ctx.storage.setAlarm(Date.now() + OLDEST_MS);
	}
}
