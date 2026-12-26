// The referee between two Pis. The arena and the rules are the game's own (../arena.ts, ../engine.ts): this only checks
// who speaks, takes their word where both say the same, and tells each what is theirs to see. It knows nothing of
// Cloudflare (worker.ts), so it is tested as it is.
import { Arena, type Paired } from "../arena.ts";
import type { Chart, Creature } from "../engine.ts";
import { OWN_CHART, OWN_TYPES, ownTeam } from "../own.ts";
import type { Playing } from "../store.ts";
import {
	CLOSED,
	type CreatureSheet,
	EVEN_LEVEL,
	type FarState,
	PROTOCOL,
	proofText,
	readToReferee,
	type Sheet,
	type ToPi,
	type ToReferee,
} from "../wire.ts";

export type Socket = { send(text: string): void; close(code: number, reason: string): void };
export type Limits = {
	/** Battles in a day; from there, nobody else begins one until tomorrow. */
	readonly battles: number;
	/** At once, all of them, and from one address. */
	readonly connections: number;
	readonly perAddress: number;
};
export type Outside = {
	readonly now: () => number;
	/** From 0 to 1, that nobody can guess. */
	readonly random: () => number;
	readonly put: (id: string, body: string) => void;
	readonly drop: (id: string) => void;
	/** Battles begun on `day`, counted where a restart doesn't lose it. */
	readonly battles: (day: string) => number;
	readonly begun: (day: string) => void;
	readonly limits: Limits;
};

const HELLO_MS = 8_000;
/** Both have to look their creatures up, the first time in somebody else's service. */
const SHEET_MS = 45_000;
/** Without looking for a battle nor playing one. */
const IDLE_MS = 15 * 60_000;
/** Messages: so many at once, and so many a second after. A person needs far fewer. */
const BURST = 20;
const PER_SECOND = 2;
const SHOWN = 20;
/** Under this, a battle always ended: what is older was left by a stop. */
export const OLDEST_MS = 60 * 60_000;

type Player = {
	readonly socket: Socket;
	readonly address: string;
	/** By which name they called the referee: they sign it. */
	readonly host: string;
	readonly nonce: string;
	key: string;
	name: string;
	api: boolean;
	tokens: number;
	at: number;
	busyAt: number;
	last: string;
	open: boolean;
	timer: ReturnType<typeof setTimeout> | undefined;
	/** One message after another. */
	line: Promise<unknown>;
};
type Preparing = {
	readonly id: string;
	readonly keys: readonly [string, string];
	readonly seeds: [number, number];
	readonly sheets: Map<string, string>;
	readonly done: (how: Paired) => void;
	readonly own: () => Paired;
	/** Whether what the creatures are is asked for. */
	readonly asks: boolean;
};

const bytesOf = (text: string): Uint8Array<ArrayBuffer> =>
	Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (each) => each.charCodeAt(0));
export const textOf = (bytes: Uint8Array): string =>
	btoa(String.fromCharCode(...bytes))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
async function proven(key: string, proof: string, text: string): Promise<boolean> {
	try {
		const held = await crypto.subtle.importKey("raw", bytesOf(key), "Ed25519", false, ["verify"]);
		return await crypto.subtle.verify("Ed25519", held, bytesOf(proof), new TextEncoder().encode(text));
	} catch {
		return false;
	}
}

const NO_WORDS = { es: "", en: "" };
/** A creature of which only the numbers are known. */
function creatureOf({ types, stats, moves }: CreatureSheet): Creature {
	const [hp, atk, def, spa, spd, spe] = stats as [number, number, number, number, number, number];
	return {
		...{ id: "", name: NO_WORDS, types: types.map(String), stats: { hp, atk, def, spa, spd, spe } },
		moves: moves.map(([type, power, accuracy, special, priority, drain]) => ({
			...{ name: NO_WORDS, type: `${type}`, power, accuracy, special: special === 1, priority, drain },
		})),
		...{ ability: NO_WORDS, art: "" },
	};
}
function chartOf(sheet: Sheet): Chart {
	const chart: Chart = {};
	for (const [from, on, effect] of sheet.chart) {
		chart[from] ??= {};
		chart[from][on] = effect;
	}
	return chart;
}

export class Referee {
	readonly #out: Outside;
	readonly #arena: Arena;
	readonly #players = new Set<Player>();
	readonly #byKey = new Map<string, Player>();
	readonly #preparing = new Set<Preparing>();
	#telling = false;

	constructor(out: Outside, kept: readonly string[]) {
		this.#out = out;
		this.#arena = new Arena({
			...{ now: out.now, random: out.random, today: () => "" },
			draw: async () => ({ team: { creatures: ownTeam(0), types: {}, chart: {} }, api: false }),
			put: (rows) => {
				for (const { kind, id, body } of rows) {
					// Of people nothing is kept, and of a battle, only while it lasts.
					if (kind !== "battle") continue;
					if ((JSON.parse(body) as Playing).battle.end === null) out.put(id, body);
					else out.drop(id);
				}
			},
			drop: (kind, id) => kind === "battle" && out.drop(id),
			pair: (first, second) => this.#pair(first, second),
			changed: () => this.#tell(),
			// Nothing is written down: whoever it happened to is let go where it happened.
			failed: () => undefined,
		});
		const battles: Playing[] = [];
		for (const body of kept) {
			const playing = JSON.parse(body) as Playing;
			if (playing.at + OLDEST_MS > out.now()) battles.push(playing);
			else out.drop(playing.id);
		}
		this.#arena.restore([], battles, false);
	}
	close(): void {
		this.#arena.close();
		for (const player of this.#players) this.#close(player, 1012, "restarting");
	}

	/** Somebody connects from `address`, which is only counted while they are here. */
	connect(
		socket: Socket,
		address: string,
		host: string,
	): { message(text: unknown): void; closed(): void } | undefined {
		const { connections, perAddress } = this.#out.limits;
		const theirs = [...this.#players].filter((each) => each.address === address).length;
		if (this.#players.size >= connections || theirs >= perAddress) {
			socket.close(CLOSED.crowded, "crowded");
			return undefined;
		}
		const now = this.#out.now();
		const nonce = textOf(crypto.getRandomValues(new Uint8Array(24)));
		const player: Player = {
			...{ socket, address, host, nonce, key: "", name: "", api: false, tokens: BURST, at: now, busyAt: now },
			...{ last: "", open: true, timer: undefined, line: Promise.resolve() },
		};
		player.timer = setTimeout(() => this.#close(player, CLOSED.bad, "no hello"), HELLO_MS);
		this.#players.add(player);
		this.#send(player, { t: "nonce", v: PROTOCOL, nonce });
		return {
			message: (text) => {
				if (!player.open) return;
				const now = this.#out.now();
				player.tokens = Math.min(BURST, player.tokens + ((now - player.at) / 1000) * PER_SECOND) - 1;
				player.at = now;
				if (player.tokens < 0) {
					this.#close(player, CLOSED.fast, "too fast");
					return;
				}
				const said = readToReferee(text);
				if (said === undefined) {
					this.#close(player, CLOSED.bad, "not understood");
					return;
				}
				player.line = player.line
					.then(() => (player.open ? this.#heard(player, said) : undefined))
					.catch(() => this.#close(player, CLOSED.bad, "something went wrong"));
			},
			closed: () => this.#gone(player),
		};
	}

	async #heard(player: Player, said: ToReferee): Promise<void> {
		if (said.t === "hello") {
			await this.#hello(player, said);
			return;
		}
		const { key } = player;
		if (key === "") {
			this.#close(player, CLOSED.bad, "who are you");
			return;
		}
		const arena = this.#arena;
		switch (said.t) {
			case "seek":
				if (said.on && this.#isFull(player)) return;
				arena.seek(key, said.on);
				break;
			case "ask":
				if (this.#isFull(player)) return;
				arena.ask(key, said.to);
				break;
			case "answer":
				if (said.yes && this.#isFull(player)) return;
				arena.answer(key, said.to, said.yes);
				break;
			case "pick":
				arena.choose(key, said.id, said.turn, said.pick);
				break;
			case "quit": {
				const preparing = this.#preparingOf(key);
				if (preparing?.id === said.id) preparing.done({ kind: "off", by: [key] });
				else arena.giveUp(key, said.id);
				break;
			}
			case "again":
				if (this.#isFull(player)) return;
				arena.again(key, said.id);
				break;
			case "leave":
				arena.leave(key, said.id);
				break;
			case "sheet":
				this.#sheet(key, said.id, said.sheet);
				break;
		}
	}
	async #hello(player: Player, { v, key, proof, name, api }: ToReferee & { t: "hello" }): Promise<void> {
		if (v !== PROTOCOL) return this.#close(player, CLOSED.old, "another version");
		if (player.key !== "" || name === "") return this.#close(player, CLOSED.bad, "not understood");
		if (!(await proven(key, proof, proofText(player.host, player.nonce, key))))
			return this.#close(player, CLOSED.unproven, "not proven");
		if (!player.open) return;
		clearTimeout(player.timer);
		player.timer = undefined;
		// The same one again: a line that was cut and isn't known to be yet.
		const before = this.#byKey.get(key);
		Object.assign(player, { key, name, api });
		this.#byKey.set(key, player);
		if (before !== undefined) this.#close(before, CLOSED.replaced, "another connection");
		await this.#arena.enter(key, name);
		this.#arena.levels(undefined, () => EVEN_LEVEL);
		this.#here();
	}
	#isFull(player: Player): boolean {
		const { battles, limits } = this.#out;
		if (battles(this.#day()) < limits.battles) return false;
		this.#close(player, CLOSED.full, "full for today");
		return true;
	}
	#day = () => new Date(this.#out.now()).toISOString().slice(0, 10);

	#here(): void {
		this.#arena.here(new Map([...this.#byKey].map(([key, { name }]) => [key, name])));
	}
	#close(player: Player, code: number, reason: string): void {
		if (!player.open) return;
		try {
			player.socket.close(code, reason);
		} catch {
			// It was closed already.
		}
		this.#gone(player);
	}
	#gone(player: Player): void {
		if (!player.open) return;
		player.open = false;
		clearTimeout(player.timer);
		this.#players.delete(player);
		const { key } = player;
		if (key === "" || this.#byKey.get(key) !== player) return;
		this.#byKey.delete(key);
		this.#preparingOf(key)?.done({ kind: "off", by: [key] });
		this.#here();
	}

	#preparingOf = (key: string): Preparing | undefined => [...this.#preparing].find(({ keys }) => keys.includes(key));
	/** The creatures of a battle: PokéAPI's if both play with them and say the same of each, or else the plugin's own. */
	async #pair(first: string, second: string): Promise<Paired> {
		const seed = () => Math.floor(this.#out.random() * 2 ** 31);
		const seeds: [number, number] = [seed(), seed()];
		const own = (): Paired => ({
			kind: "ready",
			teams: [
				{ creatures: ownTeam(seeds[0]), types: { ...OWN_TYPES }, chart: OWN_CHART },
				{ creatures: ownTeam(seeds[1]), types: { ...OWN_TYPES }, chart: OWN_CHART },
			],
			drawn: { set: "own", seeds },
		});
		const asks = [first, second].every((key) => this.#byKey.get(key)?.api === true);
		let timer: ReturnType<typeof setTimeout> | undefined;
		let preparing: Preparing | undefined;
		const how = !asks
			? own()
			: await new Promise<Paired>((done) => {
					const id = `${this.#out.now().toString(36)}-${seeds[0].toString(36)}`;
					preparing = { id, keys: [first, second], seeds, sheets: new Map(), done, own, asks };
					this.#preparing.add(preparing);
					timer = setTimeout(() => done(own()), SHEET_MS);
				});
		clearTimeout(timer);
		if (preparing !== undefined) this.#preparing.delete(preparing);
		if (how.kind === "ready") this.#out.begun(this.#day());
		return how;
	}
	#sheet(key: string, id: string, sheet: Sheet | null): void {
		const preparing = this.#preparingOf(key);
		if (preparing?.id !== id || preparing.sheets.has(key)) return;
		if (sheet === null) {
			preparing.done(preparing.own());
			return;
		}
		preparing.sheets.set(key, JSON.stringify(sheet));
		const [one, two] = preparing.keys.map((each) => preparing.sheets.get(each));
		if (one === undefined || two === undefined) {
			this.#tell();
			return;
		}
		// Neither can make theirs better: the other one, who loses by it, has to say so too.
		if (one !== two) {
			preparing.done(preparing.own());
			return;
		}
		const chart = chartOf(sheet);
		const [first, second] = sheet.teams;
		const team = (creatures: readonly CreatureSheet[]) => ({
			creatures: creatures.map(creatureOf),
			types: {},
			chart,
		});
		preparing.done({
			...{ kind: "ready", teams: [team(first), team(second)], drawn: { set: "api", seeds: preparing.seeds } },
		});
	}

	/** Tells everybody what changed for them, once for all that happened together. */
	#tell(): void {
		if (this.#telling) return;
		this.#telling = true;
		queueMicrotask(() => {
			this.#telling = false;
			const now = this.#out.now();
			for (const player of [...this.#byKey.values()])
				try {
					this.#tellOne(player, now);
				} catch {
					this.#close(player, CLOSED.bad, "something went wrong");
				}
			this.#forget();
		});
	}
	#tellOne(player: Player, now: number): void {
		const state = this.#stateOf(player.key);
		const busy = state.seeking !== 0 || state.match?.end === null || state.prepare !== null;
		if (busy) player.busyAt = now;
		clearTimeout(player.timer);
		if (!busy) {
			const left = Math.max(0, player.busyAt + IDLE_MS - now);
			player.timer = setTimeout(() => this.#close(player, CLOSED.idle, "idle"), left);
		}
		const { now: _now, ...rest } = state;
		const text = JSON.stringify(rest);
		if (text === player.last) return;
		player.last = text;
		this.#send(player, state);
	}
	readonly #known = new Set<string>();
	#forget(): void {
		for (const key of this.#byKey.keys()) this.#known.add(key);
		for (const key of this.#known) if (!this.#byKey.has(key) && this.#arena.forget(key)) this.#known.delete(key);
	}
	#send(player: Player, said: ToPi): void {
		try {
			player.socket.send(JSON.stringify(said));
		} catch {
			this.#gone(player);
		}
	}

	#stateOf(key: string): FarState {
		const view = this.#arena.viewOf(key);
		const preparing = this.#preparingOf(key);
		const playing = this.#arena.playingOf(key);
		const rival = preparing?.keys.find((each) => each !== key) ?? "";
		const { seeking, asking, refused } = view;
		return {
			...{ t: "state", now: this.#out.now(), seeking, asking, refused: refused as FarState["refused"] },
			seekers: view.seekers.slice(0, SHOWN).map(({ person, name }) => ({ key: person, name })),
			asked: view.asked.slice(0, SHOWN).map(({ person, name, until }) => ({ key: person, name, until })),
			prepare:
				preparing === undefined
					? null
					: {
							...{ id: preparing.id, name: this.#byKey.get(rival)?.name ?? "", seeds: preparing.seeds },
							sheet: !preparing.sheets.has(key),
						},
			match: playing === undefined ? null : this.#matchOf(...playing, view.match!),
		};
	}
	#matchOf(
		{ id, battle, drawn, seats, at, endsAt }: Playing,
		seat: 0 | 1,
		{
			chose,
			goneAt,
			again,
		}: { chose: boolean; goneAt: number; again: { you: boolean; rival: boolean; there: boolean } },
	): FarState["match"] {
		const side = (which: 0 | 1) => {
			const { active, team } = battle.sides[which];
			return { name: seats[which].name, active, hp: team.map(({ hp }) => hp), most: team.map(({ most }) => most) };
		};
		const { set, seeds } = drawn ?? { set: "own", seeds: [0, 0] };
		return {
			...{ id, seat, set, seeds, turn: battle.turn, sides: [side(0), side(1)], at, endsAt, chose, goneAt, again },
			happened: battle.happened.map((each) => {
				const none = { slot: 0, move: 0, hit: true, effect: 1, critical: false, hp: [0, 0] as [number, number] };
				const event = { ...none, kind: each.kind, seat: each.seat };
				if (each.kind === "late") return event;
				if (each.kind !== "attack") return { ...event, slot: each.slot };
				const { hit, effect, critical, hp } = each;
				return { ...event, move: each.at, hit, effect, critical, hp };
			}),
			end: battle.end,
		};
	}
}
