// The referee between two Pis. The arena and the rules are the game's own (../arena.ts, ../engine.ts): this only checks
// who speaks, takes their word where both say the same, and tells each what is theirs to see. It knows nothing of
// Cloudflare (worker.ts), so it is tested as it is.
import { Arena, type Paired } from "../arena.ts";
import type { Chart, Creature } from "../engine.ts";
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
	/** Battles in a day from one address: one alone can't take everybody's. */
	readonly battlesPerAddress: number;
	/** What a connection may say, of messages: a person needs far fewer. Left out: two, and twenty at once. */
	readonly perSecond?: number;
};
/**
 * What is counted of a day. An address is only here as a print of it, made with a salt that is new each day and goes
 * with it: tomorrow nobody can tell whose any of them was.
 */
export type Day = { day: string; salt: string; battles: number };
/** `spent`: battles that were begun, or called off, by whoever comes from there. */
export type Counted = { spent: number };
export type Kept = {
	readonly battles: readonly string[];
	readonly day: Day | undefined;
	readonly addresses: readonly (Counted & { readonly print: string })[];
};
export type Outside = {
	readonly now: () => number;
	/** From 0 to 1, that nobody can guess. */
	readonly random: () => number;
	readonly put: (id: string, body: string) => void;
	readonly drop: (id: string) => void;
	/** Keeps the day; a new one begins with no addresses. */
	readonly putDay: (day: Day, isNew: boolean) => void;
	readonly putAddress: (print: string, counted: Counted) => void;
	readonly limits: Limits;
};

const HELLO_MS = 8_000;
/** Both have to look their creatures up, the first time in somebody else's service. */
const SHEET_MS = 30_000;
/** After so many in a row that others spoilt, one that this Pi can't answer costs it nothing, and it looks on. */
const SPOILT = 3;
/** Without a word, but in a battle: looking for one doesn't keep a place for ever. */
const IDLE_MS = 15 * 60_000;
/** With everything taken, whoever has said nothing for this long leaves their place. */
const YIELDS_MS = 2 * 60_000;
/** Messages: so many at once, and so many a second after. A person needs far fewer. */
const BURST = 20;
const PER_SECOND = 2;
/** And so many in all, for each connection: a hundred battles take fewer. */
const MOST_MESSAGES = 5_000;
/** A challenge bothers somebody: so many at once, and then one each so long. One too many isn't passed on. */
const ASK_BURST = 5;
const ASK_EACH_MS = 2_000;
/** Whoever breaks the rules is out; with this many lines of an address doing so, all of it is, for a while. */
const OUT_AFTER = 3;
const OUT_MS = 10 * 60_000;
/** After somebody goes before anything is played, for how long they aren't paired with that rival again. */
const APART_MS = 2 * 60_000;
const SHOWN = 20;
/** What changes only for who looks around is told once a second. */
const LOBBY_MS = 1_000;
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
	tokens: number;
	/** Challenges, and when they were last counted. */
	asks: number;
	askedAt: number;
	/** Battles in a row that somebody else called off as they were got ready. */
	spoilt: number;
	/** In which order they came, of all lines. */
	came: number;
	at: number;
	busyAt: number;
	said: number;
	last: string;
	/** What was told of them alone, and when anything was. */
	lastOwn: string;
	toldAt: number;
	soon: ReturnType<typeof setTimeout> | undefined;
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
};

/** Whoever went, and from whom. */
type Apart = {
	readonly by: string;
	readonly address: string;
	readonly rival: string;
	readonly until: number;
	/** Lines from the same place that came after this one count as theirs: another key is no way around it. */
	readonly after: number;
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

async function printOf(salt: string, text: string): Promise<Uint8Array> {
	const bytes = new TextEncoder().encode(`${salt}\n${text}`);
	return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}
/** Each one's own order of the others: nobody is under all the rest for everybody. */
export function shuffled(own: string, key: string): number {
	let hash = 2_166_136_261;
	for (const letter of own + key) hash = Math.imul(hash ^ letter.charCodeAt(0), 16_777_619);
	return hash >>> 0;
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
	/** From where whoever just went came, while their battle is still here. */
	readonly #from = new Map<string, string>();
	#telling = false;
	#day: Day;
	readonly #counted = new Map<string, Counted>();
	/** How many lines of an address, and which keys, broke the rules, and until when it counts. Never kept. */
	readonly #rude = new Map<string, { times: number; until: number }>();
	/** Who isn't paired with whom for a while. Never kept either. */
	#apart: Apart[] = [];
	#comers = 0;
	/** Battles that are being got ready; those that wait for an answer are in `#preparing`. */
	#pairing = 0;

	constructor(out: Outside, kept: Kept) {
		this.#out = out;
		this.#day = kept.day ?? { day: "", salt: "", battles: 0 };
		for (const { print, spent } of kept.addresses) this.#counted.set(print, { spent });
		this.#arena = new Arena({
			...{ now: out.now, random: out.random, today: () => "" },
			// Nobody brings theirs: they are drawn for each battle.
			draw: async () => ({ creatures: [], types: {}, chart: {} }),
			put: (rows) => {
				for (const { kind, id, body } of rows) {
					// Of people nothing is kept, and of a battle, only while it lasts.
					if (kind !== "battle") continue;
					const { battle, seats } = JSON.parse(body) as Playing;
					if (battle.end === null) {
						out.put(id, body);
						continue;
					}
					out.drop(id);
					// Seen who comes against whom, and gone: nobody draws again like that.
					if (battle.turn === 1 && (battle.end.why === "left" || battle.end.why === "gaveUp"))
						this.#keepApart(seats[battle.end.winner === 0 ? 1 : 0].person, seats[battle.end.winner].person);
				}
			},
			drop: (kind, id) => kind === "battle" && out.drop(id),
			pair: (first, second) => this.#pair(first, second),
			mayPair: (one, other) => !this.#isSame(one, other) && !this.#isApart(one, other) && !this.#isApart(other, one),
			changed: () => this.#tell(),
			// Nothing is written down: whoever it happened to is let go where it happened.
			failed: () => undefined,
		});
		const battles: Playing[] = [];
		for (const body of kept.battles) {
			const playing = JSON.parse(body) as Playing;
			if (playing.at + OLDEST_MS > out.now()) battles.push(playing);
			else out.drop(playing.id);
		}
		this.#arena.restore([], battles);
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
		if (this.#isOut(address, OUT_AFTER)) {
			socket.close(CLOSED.fast, "come back later");
			return undefined;
		}
		if (this.#players.size >= connections) this.#makeRoom();
		const theirs = [...this.#players].filter((each) => each.address === address).length;
		if (this.#players.size >= connections || theirs >= perAddress) {
			socket.close(CLOSED.crowded, "crowded");
			return undefined;
		}
		const now = this.#out.now();
		const nonce = textOf(crypto.getRandomValues(new Uint8Array(24)));
		const player: Player = {
			...{ socket, address, host, nonce, key: "", name: "", tokens: BURST, at: now, busyAt: now },
			...{ asks: ASK_BURST, askedAt: now, spoilt: 0, came: ++this.#comers },
			...{ last: "", lastOwn: "", toldAt: 0, soon: undefined, said: 0, open: true, timer: undefined },
			line: Promise.resolve(),
		};
		player.timer = setTimeout(() => this.#close(player, CLOSED.bad, "no hello"), HELLO_MS);
		this.#players.add(player);
		this.#send(player, { t: "nonce", v: PROTOCOL, nonce });
		return {
			message: (text) => {
				if (!player.open) return;
				const now = this.#out.now();
				player.tokens =
					Math.min(
						BURST,
						player.tokens + ((now - player.at) / 1000) * (this.#out.limits.perSecond ?? PER_SECOND),
					) - 1;
				player.at = now;
				player.busyAt = now;
				if (player.tokens < 0) {
					this.#throwOut(player, CLOSED.fast, "too fast");
					return;
				}
				if (++player.said > MOST_MESSAGES) {
					this.#close(player, CLOSED.idle, "that is all for one connection");
					return;
				}
				const said = readToReferee(text);
				if (said === undefined) {
					this.#throwOut(player, CLOSED.bad, "not understood");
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
				if (said.on && (await this.#isFull(player))) return;
				arena.seek(key, said.on);
				break;
			case "ask":
				if (await this.#isFull(player)) return;
				if (this.#mayAsk(player)) arena.ask(key, said.to);
				else arena.refuse(key, "wait");
				break;
			case "answer":
				if (said.yes && (await this.#isFull(player))) return;
				arena.answer(key, said.to, said.yes);
				break;
			case "pick":
				arena.choose(key, said.id, said.turn, said.pick);
				break;
			case "quit": {
				const preparing = this.#preparingOf(key);
				if (preparing?.id === said.id) {
					// Who answered, and is kept waiting, goes for nothing. Whose the creatures are isn't known yet.
					preparing.done({ kind: "off", by: [key], isFree: preparing.sheets.has(key) });
				} else arena.giveUp(key, said.id);
				break;
			}
			case "again":
				if (await this.#isFull(player)) return;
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
	#mayAsk(player: Player): boolean {
		const now = this.#out.now();
		player.asks = Math.min(ASK_BURST, player.asks + (now - player.askedAt) / ASK_EACH_MS);
		player.askedAt = now;
		if (player.asks < 1) return false;
		player.asks -= 1;
		return true;
	}
	async #hello(player: Player, { v, key, proof, name }: ToReferee & { t: "hello" }): Promise<void> {
		if (v !== PROTOCOL) return this.#close(player, CLOSED.old, "another version");
		if (player.key !== "" || name === "") return this.#close(player, CLOSED.bad, "not understood");
		if (!(await proven(key, proof, proofText(player.host, player.nonce, key))))
			return this.#close(player, CLOSED.unproven, "not proven");
		if (!player.open) return;
		if (this.#isOut(key, 1)) return this.#close(player, CLOSED.fast, "come back later");
		clearTimeout(player.timer);
		player.timer = undefined;
		// The same one again: a line that was cut and isn't known to be yet.
		const before = this.#byKey.get(key);
		Object.assign(player, { key, name });
		this.#byKey.set(key, player);
		if (before !== undefined) this.#close(before, CLOSED.replaced, "another connection");
		await this.#arena.enter(key, name);
		this.#arena.levels(undefined, () => EVEN_LEVEL);
		this.#here();
	}
	/** Whoever breaks the rules, by their line and their key; and all of an address, once several of it did. */
	#throwOut(player: Player, code: number, reason: string): void {
		const now = this.#out.now();
		for (const [who, { until }] of this.#rude) if (until <= now) this.#rude.delete(who);
		if (this.#rude.size < 10_000)
			for (const who of [player.address, player.key])
				if (who !== "") this.#rude.set(who, { times: (this.#rude.get(who)?.times ?? 0) + 1, until: now + OUT_MS });
		this.#close(player, code, reason);
	}
	#isOut(who: string, after: number): boolean {
		const rude = this.#rude.get(who);
		return rude !== undefined && rude.until > this.#out.now() && rude.times >= after;
	}
	/** The same name from the same place: a line of theirs that isn't known to be cut yet. */
	#isSame(one: string, other: string): boolean {
		const [a, b] = [this.#byKey.get(one), this.#byKey.get(other)];
		return a !== undefined && a.address === b?.address && a.name === b.name;
	}
	/** `by` went from `rival`: they aren't paired again for a while, nor with another key. Whoever else is there already is. */
	#keepApart(by: string, rival: string): void {
		const now = this.#out.now();
		this.#apart = this.#apart.filter(({ until }) => until > now);
		const address = this.#byKey.get(by)?.address ?? this.#from.get(by) ?? by;
		// Twice from the same place: that isn't somebody else who happens to be there.
		const isAgain = this.#apart.some((each) => each.address === address && each.rival === rival);
		this.#apart.push({ by, address, rival, until: now + APART_MS, after: isAgain ? 0 : this.#comers });
	}
	/** Whether `one` has to wait for `rival`, by what they did. */
	#isApart(one: string, rival: string): boolean {
		const now = this.#out.now();
		const player = this.#byKey.get(one);
		return this.#apart.some(
			(each) =>
				each.rival === rival &&
				each.until > now &&
				(each.by === one || (each.address === player?.address && player.came > each.after)),
		);
	}
	/** Whoever has said nothing for the longest, and isn't playing, gives their place. */
	#makeRoom(): void {
		const now = this.#out.now();
		const [quiet] = [...this.#players]
			.filter(({ key, busyAt }) => now - busyAt >= YIELDS_MS && !this.#isPlaying(key))
			.sort((a, b) => a.busyAt - b.busyAt);
		if (quiet !== undefined) this.#close(quiet, CLOSED.idle, "somebody else needs the place");
	}
	readonly #isPlaying = (key: string): boolean =>
		this.#preparingOf(key) !== undefined || this.#arena.playingOf(key)?.[0].battle.end === null;

	async #isFull(player: Player): Promise<boolean> {
		const { battles, battlesPerAddress } = this.#out.limits;
		const { counted } = await this.#countOf(player.address);
		if (this.#day.battles < battles && counted.spent < battlesPerAddress) return false;
		this.#close(player, CLOSED.full, "full for today");
		return true;
	}
	/** Today, which begins with the first one who needs it. */
	#today(): Day {
		const day = new Date(this.#out.now()).toISOString().slice(0, 10);
		if (this.#day.day !== day) {
			this.#day = { day, salt: textOf(crypto.getRandomValues(new Uint8Array(24))), battles: 0 };
			this.#counted.clear();
			this.#out.putDay(this.#day, true);
		}
		return this.#day;
	}
	async #countOf(address: string): Promise<{ print: string; counted: Counted }> {
		const { salt } = this.#today();
		const print = textOf((await printOf(salt, address)).slice(0, 12));
		return { print, counted: this.#counted.get(print) ?? { spent: 0 } };
	}
	#count(print: string, more: number): void {
		const counted = { spent: (this.#counted.get(print)?.spent ?? 0) + more };
		this.#counted.set(print, counted);
		this.#out.putAddress(print, counted);
	}
	/** Every word that was heard has been dealt with, but for what somebody has to answer. */
	async settled(): Promise<void> {
		for (let quiet = 0; quiet < 3; ) {
			const lines = [...this.#players].map(({ line }) => line);
			await Promise.all(lines);
			// As long as a print takes: that is all there is to wait for.
			await printOf("", "");
			const isQuiet = [...this.#players].every(({ line }) => lines.includes(line));
			quiet = isQuiet && !this.#telling && this.#pairing === this.#preparing.size ? quiet + 1 : 0;
		}
	}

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
		clearTimeout(player.soon);
		this.#players.delete(player);
		const { key } = player;
		if (key === "" || this.#byKey.get(key) !== player) return;
		this.#from.set(key, player.address);
		this.#byKey.delete(key);
		this.#preparingOf(key)?.done({ kind: "off", by: [key] });
		this.#here();
	}

	readonly #preparingOf = (key: string): Preparing | undefined =>
		[...this.#preparing].find(({ keys }) => keys.includes(key));
	/**
	 * The creatures of a battle, or none, if they can't be had whole and the same in both Pis. It counts from here.
	 */
	async #pair(first: string, second: string): Promise<Paired> {
		this.#pairing++;
		try {
			return await this.#pairNow([first, second]);
		} finally {
			this.#pairing--;
		}
	}
	async #pairNow(keys: readonly [string, string]): Promise<Paired> {
		const gone = () => keys.filter((key) => !this.#byKey.has(key));
		const [one, two] = keys.map((key) => this.#byKey.get(key));
		const { battles, battlesPerAddress } = this.#out.limits;
		if (one === undefined || two === undefined) return { kind: "off", by: gone() };
		const [a, b] = [await this.#countOf(one.address), await this.#countOf(two.address)];
		const day = this.#today();
		if (day.battles >= battles) return { kind: "off", by: keys };
		const isSpent = [a, b].map(({ print }) => (this.#counted.get(print)?.spent ?? 0) >= battlesPerAddress);
		if (isSpent.includes(true)) return { kind: "off", by: keys.filter((_key, at) => isSpent[at]) };
		if (gone().length > 0) return { kind: "off", by: gone() };
		day.battles += 1;
		this.#out.putDay(day, false);
		for (const { print } of [a, b]) this.#count(print, 1);
		const how = await this.#ask(keys);
		if (how.kind === "ready") {
			one.spoilt = 0;
			two.spoilt = 0;
			return how;
		}
		const isExcused = (at: number) => how.isUnready === true && [one, two][at]!.spoilt >= SPOILT;
		const by = how.by.filter((key) => !isExcused(keys.indexOf(key)));
		for (const [at, player] of [one, two].entries())
			player.spoilt = how.by.includes(keys[at]!) ? 0 : player.spoilt + 1;
		// Whoever it was called off by spent it, and the other one didn't. What was drawn had been seen, so they aren't
		// paired again at once: a Pi that says that it can't have them doesn't get to choose either.
		day.battles = Math.max(0, day.battles - 1);
		this.#out.putDay(day, false);
		for (const [at, { print }] of [a, b].entries())
			if (how.isFree === true || !by.includes(keys[at]!)) this.#count(print, -1);
		// With nobody to tell who it was, both.
		for (const [who, rival] of [keys, [keys[1], keys[0]] as const])
			if (how.by.length === 0 || how.by.includes(who)) this.#keepApart(who, rival);
		return { ...how, by };
	}
	#seeds(): [number, number] {
		const seed = () => Math.floor(this.#out.random() * 2 ** 31);
		return [seed(), seed()];
	}
	/**
	 * Asks both what the creatures of two seeds are. Whose each two are isn't told, nor known here: it is thrown once both
	 * have answered. So whatever anybody does after seeing them, they gain nothing.
	 */
	async #ask(keys: readonly [string, string]): Promise<Paired> {
		let timer: ReturnType<typeof setTimeout> | undefined;
		let preparing: Preparing | undefined;
		const how = await new Promise<Paired>((done) => {
			const id = `p${textOf(crypto.getRandomValues(new Uint8Array(12)))}`;
			const sheets = new Map<string, string>();
			preparing = { id, keys, seeds: this.#seeds(), sheets, done };
			this.#preparing.add(preparing);
			timer = setTimeout(
				() => done({ kind: "off", by: keys.filter((key) => !sheets.has(key)), isUnready: true }),
				SHEET_MS,
			);
			this.#tell();
		});
		clearTimeout(timer);
		if (preparing !== undefined) this.#preparing.delete(preparing);
		return how;
	}
	#sheet(key: string, id: string, sheet: Sheet | null): void {
		const preparing = this.#preparingOf(key);
		if (preparing?.id !== id || preparing.sheets.has(key)) return;
		if (sheet === null) {
			preparing.done({ kind: "off", by: [key], isUnready: true });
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
			// Nobody can tell which of them is wrong.
			preparing.done({ kind: "off", by: [], isUnready: true });
			return;
		}
		const chart = chartOf(sheet);
		const [first, second] = sheet.teams;
		const team = (creatures: readonly CreatureSheet[]) => ({
			creatures: creatures.map(creatureOf),
			types: {},
			chart,
		});
		const [x, y] = preparing.seeds;
		preparing.done(
			this.#out.random() < 0.5
				? { kind: "ready", teams: [team(first), team(second)], drawn: { seeds: [x, y] } }
				: { kind: "ready", teams: [team(second), team(first)], drawn: { seeds: [y, x] } },
		);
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
		clearTimeout(player.timer);
		if (state.match?.end !== null || state.match === null) {
			const left = Math.max(0, player.busyAt + IDLE_MS - now);
			player.timer = setTimeout(() => this.#close(player, CLOSED.idle, "idle"), left);
		} else player.busyAt = now;
		const { now: _now, seekers, asked, ...own } = state;
		const [mine, all] = [JSON.stringify(own), JSON.stringify([own, seekers, asked])];
		if (all === player.last) return;
		// What others do can wait a moment: however many they are, nobody is buried under it.
		if (mine === player.lastOwn && now - player.toldAt < LOBBY_MS) {
			player.soon ??= setTimeout(
				() => {
					player.soon = undefined;
					this.#tell();
				},
				LOBBY_MS - (now - player.toldAt),
			);
			return;
		}
		Object.assign(player, { last: all, lastOwn: mine, toldAt: now });
		this.#send(player, state);
	}
	readonly #known = new Set<string>();
	#forget(): void {
		for (const key of this.#byKey.keys()) this.#known.add(key);
		for (const key of this.#known)
			if (!this.#byKey.has(key) && this.#arena.forget(key)) {
				this.#known.delete(key);
				this.#from.delete(key);
			}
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
		const nonce = this.#byKey.get(key)?.nonce ?? "";
		const { seeking, asking, refused } = view;
		return {
			...{ t: "state", now: this.#out.now(), seeking, asking, refused: refused as FarState["refused"] },
			seekers: view.seekers
				.map(({ person, name }) => ({ key: person, name, place: shuffled(nonce, person) }))
				.sort((a, b) => a.place - b.place)
				.slice(0, SHOWN)
				.map(({ key, name }) => ({ key, name })),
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
		const { seeds } = drawn ?? { seeds: [0, 0] };
		return {
			...{ id, seat, seeds, turn: battle.turn, sides: [side(0), side(1)], at, endsAt, chose, goneAt, again },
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
