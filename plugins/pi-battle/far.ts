// Playing with people of other Pis, as Pi's server does it: a line to the referee for each person who turned it on, and
// only while they have the game open. It sends the name they chose, whether they play with PokéAPI's, and what they
// play; and shows what comes back with this Pi's own creatures, by their numbers.
import { webcrypto } from "node:crypto";
import { lookup } from "node:dns";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { WebSocket } from "@earendil-works/pi-roam/v1/server";
import { ASK_MS } from "./arena.ts";
import type { FarView, Match, Shown } from "./contract.ts";
import type { Team } from "./dex.ts";
import { type Creature, effectOn, movesOf } from "./engine.ts";
import { begins, follows, type Known } from "./obeys.ts";
import type { Person } from "./store.ts";
import {
	CLOSED,
	type CreatureSheet,
	cleanName,
	EVEN_LEVEL,
	type FarMatch,
	type FarState,
	MOST_TO_PI,
	type Pick,
	PROTOCOL,
	proofText,
	readToPi,
	type Sheet,
	type ToReferee,
} from "./wire.ts";

const HANDSHAKE_MS = 10_000;
/** From the first word to being let in. */
const HELLO_MS = 15_000;
/** The referee waits a little more than this. */
const LOOKUP_MS = 26_000;
/** So many of these at once, as rivals go, and then one each so long: nobody makes this Pi ask without end. */
const LOOKUPS = 3;
const LOOKUP_EACH_MS = 10_000;
const PING_MS = 25_000;
/** Between a try and the next; after the last, it waits for the person to ask. */
const AGAIN_MS = [1_000, 2_000, 5_000, 10_000, 20_000, 40_000, 60_000, 60_000] as const;
/** A line that held for this long wasn't a bad one: the next tries begin anew. */
const HELD_MS = 60_000;
/** What a referee may say: so many at once, and so many a second after. One that follows the rules says far fewer. */
const BURST = 60;
const PER_SECOND = 10;
/** A page that was closed or reloaded: for how long its battle, and its looking, are still wanted. */
const BATTLE_WAITS_MS = 60_000;
const SEEK_WAITS_MS = 10_000;
/** A battle may still come of what was just called off. */
const LATE_MS = 10_000;
/** From here on it was played: before, it says nothing of anybody. */
const PLAYED_TURNS = 2;

/** Names to begin with: nobody's own. */
const NAMES = ["Ovillo", "Bichito", "Pibot", "Nubarron"] as const;
export const anyName = (random: () => number): string =>
	`${NAMES[Math.floor(random() * NAMES.length)]} ${100 + Math.floor(random() * 9900)}`;

/** Only for this plugin's tests, and for who runs a referee on this machine to try it: said when Pi is started. */
const mayBeHere = () => process.env.PI_BATTLE_LOCAL_REFEREE === "1";
/** Names that mean something only inside a network. */
const INSIDE = /(^|\.)(local|localhost|internal|intranet|lan|home|corp|private|test|invalid|arpa|ts\.net)$/;
/**
 * Where a referee is, as an Admin writes it; `undefined`: it is no address of one. On the internet, by its name and with
 * a lock: neither a number nor a name of this network, so nobody is sent to knock at what is in here.
 */
export function refereeAddress(text: string): string | undefined {
	const written = text.trim().replace(/^http(s?):/i, "ws$1:");
	if (!URL.canParse(written)) return undefined;
	const { protocol, hostname, host, pathname, username, password, search, hash } = new URL(written);
	if (username + password + search + hash !== "" || pathname !== "/") return undefined;
	const isHere = hostname === "127.0.0.1" || hostname === "localhost";
	if (isHere) return mayBeHere() && /^wss?:$/.test(protocol) ? `${protocol}//${host}` : undefined;
	const name = hostname.replace(/\.$/, "");
	const isPublic = /^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(name) && !INSIDE.test(name);
	return protocol === "wss:" && isPublic ? `wss://${host}` : undefined;
}
const PRIVATE = new BlockList();
for (const [net, bits] of [
	...([
		["0.0.0.0", 8],
		["10.0.0.0", 8],
		["100.64.0.0", 10],
		["127.0.0.0", 8],
		["169.254.0.0", 16],
	] as const),
	...([
		["172.16.0.0", 12],
		["192.0.0.0", 24],
		["192.168.0.0", 16],
		["198.18.0.0", 15],
		["224.0.0.0", 3],
	] as const),
])
	PRIVATE.addSubnet(net, bits, "ipv4");
/** A public name may still lead inside: whatever it leads to has to be outside too. */
export function isOutside(address: string): boolean {
	const v4 = /^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
	if (v4 !== undefined) return isIP(v4) === 4 && !PRIVATE.check(v4);
	// What is given out of IPv6 begins with 2 or 3; the ways into IPv4 are left out.
	return isIP(address) === 6 && /^[23]/.test(address) && !/^(2002|2001:0?:|64:)/i.test(address);
}
const lookOutside: LookupFunction = (hostname, options, done) => {
	lookup(hostname, { ...options, all: true }, (error, found) => {
		const [first] = found ?? [];
		if (error !== null || first === undefined) done(error ?? new Error("nowhere"), "", 4);
		else if (!found.every(({ address }) => isOutside(address))) done(new Error("not on the internet"), "", 4);
		else if (options.all === true) done(null, found);
		else done(null, first.address, first.family);
	});
};

const { subtle } = webcrypto;
/** A pair of keys: made for a line, and kept nowhere. */
type Key = { readonly name: string; prove(text: string): Promise<string> };
async function newKey(): Promise<Key> {
	const pair = (await subtle.generateKey("Ed25519", false, ["sign", "verify"])) as webcrypto.CryptoKeyPair;
	return {
		name: Buffer.from(await subtle.exportKey("raw", pair.publicKey)).toString("base64url"),
		prove: async (text) =>
			Buffer.from(await subtle.sign("Ed25519", pair.privateKey, new TextEncoder().encode(text))).toString(
				"base64url",
			),
	};
}

/** Two teams as numbers: the same creatures give the same numbers in any Pi. */
export function sheetOf(teams: readonly [Team, Team]): Sheet {
	const names = Object.keys({ ...teams[0].types, ...teams[1].types });
	const numberOf = (type: string) => names.indexOf(type) + 1;
	const creature = ({ types, stats, moves }: Creature): CreatureSheet => ({
		types: types.map(numberOf),
		stats: [stats.hp, stats.atk, stats.def, stats.spa, stats.spd, stats.spe],
		moves: moves.map(({ type, power, accuracy, special, priority, drain }) => [
			...([numberOf(type), power, accuracy, special ? 1 : 0, priority, drain] as const),
		]),
	});
	const all = teams.flatMap(({ creatures }) => creatures);
	const sorted = (types: string[]) => [...new Set(types)].sort((a, b) => numberOf(a) - numberOf(b));
	const from = sorted(all.flatMap(({ moves }) => moves.map(({ type }) => type)));
	const on = sorted(all.flatMap(({ types }) => types));
	const chart: Sheet["chart"] = [];
	for (const attack of from)
		for (const type of on) {
			const effect = teams[0].chart[attack]?.[type] ?? 1;
			if (effect !== 1) chart.push([numberOf(attack), numberOf(type), effect]);
		}
	return { teams: [teams[0].creatures.map(creature), teams[1].creatures.map(creature)], chart };
}

type End = NonNullable<FarMatch["end"]>;
export type Outside = {
	/** Two of PokéAPI's by a seed; rejects when they can't be had whole, or the setting is off. */
	readonly draw: (seed: number) => Promise<Team>;
	readonly referee: () => string;
	readonly save: (person: string, far: NonNullable<Person["far"]>) => void;
	/** They were paired: they look for nobody here any more. */
	readonly paired: (person: string) => void;
	/** One that was played by the rules, once. */
	readonly ended: (person: string, how: { rival: string; won: boolean; why: End["why"] }) => void;
	readonly changed: () => void;
	/** Something went wrong where nobody waits for it: it is told, and Pi goes on. */
	readonly failed: (error: unknown) => void;
};
type Line = FarView["line"];
type Teams = readonly [Team, Team];
/** What a line is at: who speaks out of turn isn't a referee. */
type Stage = "nonce" | "proving" | "in";
/** A battle as this Pi takes it, after comparing what it is told with the rules. */
type Battle = {
	match: FarMatch;
	readonly teams: Teams;
	/** What was chosen, and in which turn. */
	pick: { turn: number; pick: Pick } | undefined;
	/** Since when the rival is said to be gone, by this Pi's clock; 0: they are there. */
	goneSince: number;
	/** When it was last told of. */
	toldAt: number;
	/** Since when this turn is being played, by this Pi's clock. */
	turnSince: number;
	/** The line was cut since it was last told. */
	wasCut: boolean;
	/** Some of it went by unseen: it counts for nothing. */
	isLoose: boolean;
};
/** Why a line is ended by this Pi. */
class Rude extends Error {}

class Link {
	readonly person: string;
	readonly #out: Outside;
	far: NonNullable<Person["far"]>;
	line: Line = "off";
	here = false;
	/** Of the lobby; what it says of battles is taken apart. */
	#lobby: FarState | undefined;
	#preparing: { id: string; name: string; answered: boolean } | undefined;
	#battle: Battle | undefined;
	/** The server's clock less the referee's. */
	#behind = 0;
	/** The person looks for a battle, also when the line comes back. */
	#seeks = false;
	/** How many may be looked up now, and when that was last counted. */
	#lookups = { left: LOOKUPS, at: 0 };
	/** They were looking when what is being got ready began. */
	#wasSeeking = false;
	/** What was being got ready was called off by the other one, and they go on looking once the referee says so. */
	#goesOn = false;
	/** Until when a battle may begin: only of something the person did, and one for each. */
	#mayBegin = 0;
	/** Until when one that began as the person was going out of it may still come: it is left, too. */
	#declines = 0;
	/** Those they went out of: whatever is said of them comes late. */
	readonly #over = new Set<string>();
	/** The creatures that were looked up for a battle, by their seeds. */
	#looked: { seeds: string; teams: Teams } | undefined;
	#socket: WebSocket | undefined;
	#stage: Stage = "nonce";
	#key: Key | undefined;
	#allowance = { left: BURST, at: 0 };
	#tries = 0;
	#openedAt = 0;
	#again: NodeJS.Timeout | undefined;
	#wait: NodeJS.Timeout | undefined;
	#ping: NodeJS.Timeout | undefined;
	#away: NodeJS.Timeout | undefined;
	#awayAt = 0;

	constructor(person: string, far: NonNullable<Person["far"]>, out: Outside) {
		this.person = person;
		this.far = far;
		this.#out = out;
	}

	/** `act`, whose failure ends the line and not Pi: what comes on it is a stranger's. */
	#safely(act: () => unknown): void {
		try {
			act();
		} catch (error) {
			this.#broke(error);
		}
	}
	/** One that breaks the rules isn't called again by itself. */
	#broke(error: unknown): void {
		if (!(error instanceof Rude)) this.#out.failed(error);
		this.stop();
		this.line = "rude";
		this.#out.changed();
	}

	get #isWanted(): boolean {
		return this.far.on && this.#out.referee() !== "";
	}
	/** Opens or closes the line, by what there is now. */
	settle(): void {
		if (!this.#isWanted) this.stop();
		else if (this.here) {
			clearTimeout(this.#away);
			// Whoever comes back later than this isn't looking any more.
			if (this.#awayAt !== 0 && Date.now() - this.#awayAt > SEEK_WAITS_MS) this.#seeks = false;
			this.#awayAt = 0;
			if (this.#socket === undefined && this.#again === undefined && (this.line === "off" || this.line === "down"))
				this.#safely(() => this.#open());
		} else if (this.#awayAt === 0) {
			// The page went: the line is cut now, and the battle waits here as long as it does there.
			this.#cut();
			this.line = "off";
			this.#awayAt = Date.now();
			if (this.#battle !== undefined)
				this.#away = setTimeout(() => this.#safely(() => this.stop()), BATTLE_WAITS_MS);
		}
	}
	/** The person asks for it again, or something of it changed. */
	renew(): void {
		if (this.busy && this.line === "on") return;
		const seeks = this.#seeks;
		const battle = this.#battle;
		const key = this.#key;
		this.stop();
		if (battle !== undefined && this.#isWanted) [this.#battle, this.#key] = [battle, key];
		this.#seeks = seeks;
		this.settle();
	}
	/** Ends the line at once, without waiting for whoever is at the other end. */
	#cut(): void {
		for (const timer of [this.#again, this.#wait, this.#ping]) clearTimeout(timer);
		this.#again = undefined;
		const socket = this.#socket;
		this.#socket = undefined;
		this.#stage = "nonce";
		this.#lobby = undefined;
		this.#preparing = undefined;
		this.#goesOn = false;
		if (this.#battle !== undefined) this.#battle.wasCut = true;
		socket?.terminate();
	}
	/** All of it: nothing is left open, nor waited for. */
	stop(): void {
		this.#cut();
		clearTimeout(this.#away);
		this.line = "off";
		this.#battle = undefined;
		this.#looked = undefined;
		this.#key = undefined;
		this.#seeks = false;
		this.#mayBegin = 0;
		this.#declines = 0;
		this.#tries = 0;
		this.#awayAt = 0;
		this.#over.clear();
	}
	/** A battle, or one being got ready. */
	get busy(): boolean {
		return this.#preparing !== undefined || this.#battle?.match.end === null;
	}
	get seeking(): boolean {
		return this.#seeks || (this.#lobby?.seeking ?? 0) !== 0;
	}
	/** Whether `id` is of a battle, or of one being got ready, of this line. */
	has(id: string): boolean {
		return this.#battle?.match.id === id || this.#preparing?.id === id;
	}

	#say(said: ToReferee): void {
		if (this.#socket?.readyState === WebSocket.OPEN && this.#stage === "in") this.#socket.send(JSON.stringify(said));
	}
	/** The person did something that a battle may come of. */
	#wants(forMs: number): void {
		this.#mayBegin = Math.max(this.#mayBegin, Date.now() + forMs);
	}
	seek(on: boolean): void {
		this.#goesOn = false;
		if (this.#seeks && !on) this.#mayBegin = Date.now() + LATE_MS;
		this.#seeks = on;
		this.#say({ t: "seek", on });
		// It was closed for being idle: there is a reason now.
		if (on && this.line === "off") this.settle();
	}
	ask(to: string): void {
		this.#wants(ASK_MS + LATE_MS);
		this.#say({ t: "ask", to });
	}
	answer(to: string, yes: boolean): void {
		if (yes) this.#wants(LATE_MS);
		this.#say({ t: "answer", to, yes });
	}
	choose(turn: number, pick: Pick): void {
		const battle = this.#battle;
		if (battle === undefined || battle.match.end !== null || battle.match.turn !== turn || battle.match.chose) return;
		if (battle.pick?.turn === turn || this.#stage !== "in") return;
		battle.pick = { turn, pick };
		battle.match = { ...battle.match, chose: true };
		this.#say({ t: "pick", id: battle.match.id, turn, pick });
		this.#out.changed();
	}
	again(): void {
		const battle = this.#battle;
		if (battle === undefined || battle.match.end === null) return;
		this.#wants(10 * 60_000);
		battle.match = { ...battle.match, again: { ...battle.match.again, you: true } };
		this.#say({ t: "again", id: battle.match.id });
	}
	/**
	 * Out of it, here and now: the referee is told, and isn't waited for. It is a defeat, also of one being got ready,
	 * whose creatures were drawn already; but not if this Pi has answered and it is the rival who doesn't.
	 */
	quit(): void {
		const battle = this.#battle;
		if (this.#preparing !== undefined) {
			const { id, name, answered } = this.#preparing;
			this.#say({ t: "quit", id });
			this.#over.add(id);
			this.#preparing = undefined;
			this.#mayBegin = 0;
			this.#declines = Date.now() + LATE_MS;
			if (!answered) this.#out.ended(this.person, { rival: name, won: false, why: "gaveUp" });
		} else if (battle !== undefined && battle.match.end === null) {
			const { id, seat } = battle.match;
			this.#say({ t: "quit", id });
			this.#ended(
				battle,
				{ ...battle.match, happened: [], end: { winner: seat === 0 ? 1 : 0, why: "gaveUp" } },
				true,
			);
		}
	}
	leave(): void {
		const battle = this.#battle;
		if (battle === undefined) return;
		if (battle.match.end === null) this.quit();
		this.#say({ t: "leave", id: battle.match.id });
		this.#over.add(battle.match.id);
		// Another may be beginning right now, if it was asked for.
		if (this.#mayBegin > Date.now()) this.#declines = Date.now() + LATE_MS;
		this.#battle = undefined;
		this.#mayBegin = 0;
	}
	/** Whether `id` is one that began as the person went: it is gone out of, and isn't the referee's fault. Once. */
	#isDeclined(id: string): boolean {
		if (this.#over.has(id)) return true;
		const now = Date.now();
		// Asked for again since: it is as good as another.
		if (now > this.#declines || this.#seeks || now <= this.#mayBegin) return false;
		this.#declines = 0;
		this.#over.add(id);
		this.#say({ t: "quit", id });
		this.#say({ t: "leave", id });
		return true;
	}

	#open(): void {
		this.line = this.#tries === 0 ? "connecting" : "down";
		// Kept from before, it may be one that isn't taken any more.
		const address = refereeAddress(this.#out.referee());
		if (address === undefined) throw new Rude("not an address of a referee");
		const { host, hostname } = new URL(address);
		const isHere = hostname === "127.0.0.1" || hostname === "localhost";
		const socket = new WebSocket(`${address}/v1`, {
			...{
				handshakeTimeout: HANDSHAKE_MS,
				maxPayload: MOST_TO_PI,
				perMessageDeflate: false,
				followRedirects: false,
			},
			...(isHere ? {} : { lookup: lookOutside }),
		});
		this.#socket = socket;
		this.#stage = "nonce";
		this.#openedAt = Date.now();
		this.#allowance = { left: BURST, at: Date.now() };
		/** Of this line and no other; whatever goes wrong in it ends here. */
		const on = (act: () => unknown) => {
			if (this.#socket === socket) this.#safely(act);
		};
		let alive = true;
		socket.on("pong", () => {
			alive = true;
		});
		socket.on("open", () =>
			on(() => {
				this.#wait = setTimeout(() => on(() => this.#closed(0)), HELLO_MS);
				// A line that was cut says nothing: without an answer it is closed, and opened again.
				this.#ping = setInterval(
					() =>
						on(() => {
							if (!alive || socket.readyState !== WebSocket.OPEN) this.#closed(0);
							else {
								alive = false;
								socket.ping();
							}
						}),
					PING_MS,
				);
			}),
		);
		// What went wrong comes with the close, and is told there; but for what no WebSocket says, as one too long.
		socket.on("error", (error: Error & { code?: string }) =>
			on(() => {
				if (error.code?.startsWith("WS_ERR_") === true) throw new Rude(error.code);
			}),
		);
		socket.on("ping", () => on(() => this.#count()));
		socket.on("message", (data: Buffer, isBinary: boolean) =>
			on(() => this.#heard(socket, host, isBinary ? "" : data.toString())),
		);
		socket.on("close", (code: number) => on(() => this.#closed(code)));
		this.#out.changed();
	}
	/** One more thing it says. */
	#count(): void {
		const now = Date.now();
		const { left, at } = this.#allowance;
		this.#allowance = { left: Math.min(BURST, left + ((now - at) / 1000) * PER_SECOND) - 1, at: now };
		if (this.#allowance.left < 0) throw new Rude("it says too much");
	}
	#heard(socket: WebSocket, host: string, text: string): void {
		this.#count();
		const said = readToPi(text);
		if (said === undefined) throw new Rude("not understood");
		if (said.t === "nonce") {
			if (this.#stage !== "nonce") throw new Rude("a nonce out of turn");
			this.#stage = "proving";
			if (said.v !== PROTOCOL) this.#closed(CLOSED.old);
			else
				this.#prove(socket, host, said.nonce).catch((error) => {
					if (this.#socket === socket) this.#broke(error);
				});
		} else if (this.#stage !== "in") throw new Rude("a state out of turn");
		else this.#told(said);
	}
	async #prove(socket: WebSocket, host: string, nonce: string): Promise<void> {
		// A new one each time, so nobody can tell who comes back; the same while a battle needs it.
		if (this.#battle === undefined) this.#key = undefined;
		this.#key ??= await newKey();
		const { name: key, prove } = this.#key;
		const proof = await prove(proofText(host, nonce, key));
		if (this.#socket !== socket || socket.readyState !== WebSocket.OPEN) return;
		socket.send(JSON.stringify({ t: "hello", v: PROTOCOL, key, proof, name: this.far.name }));
		clearTimeout(this.#wait);
		this.#stage = "in";
		this.line = "on";
		if (this.#seeks) this.#say({ t: "seek", on: true });
		this.#out.changed();
	}
	#closed(code: number): void {
		if (Date.now() - this.#openedAt > HELD_MS) this.#tries = 0;
		this.#cut();
		const wait = AGAIN_MS[this.#tries];
		this.#tries++;
		if (code === CLOSED.old) this.line = "old";
		else if (code === CLOSED.full) this.line = "full";
		else if (code === CLOSED.idle) this.line = "off";
		else if (wait === undefined) this.line = "stopped";
		else {
			this.line = code === CLOSED.crowded ? "crowded" : "down";
			this.#again = setTimeout(
				() => {
					this.#again = undefined;
					this.#safely(() => this.#isWanted && this.here && this.#open());
				},
				wait * (0.8 + Math.random() * 0.4),
			);
			this.#out.changed();
			return;
		}
		// The rest waits for the person.
		this.#seeks = false;
		this.#tries = 0;
		this.#out.changed();
	}

	#told(state: FarState): void {
		this.#lobby = state;
		this.#behind = Date.now() - state.now;
		const { prepare, match } = state;
		if (prepare === null && this.#preparing !== undefined && match?.end !== null) {
			this.#preparing = undefined;
			// Called off by the other one: it goes on looking for whoever was.
			this.#goesOn = match === null && this.#wasSeeking;
		} else if (prepare === null) this.#preparing = undefined;
		else if (!this.#isDeclined(prepare.id)) this.#prepares(prepare);
		// Not always in the same breath.
		if (this.#goesOn && state.seeking !== 0) {
			this.#goesOn = false;
			this.#seeks = true;
		}
		if (match !== null && (this.#battle?.match.id === match.id || !this.#isDeclined(match.id))) this.#plays(match);
		else if (match === null && this.#battle !== undefined) {
			// It knows nothing of it any more: nor does anybody.
			if (this.#battle.match.end === null) this.#battle = undefined;
			else this.#battle.match = { ...this.#battle.match, again: { you: false, rival: false, there: false } };
		}
		this.#out.changed();
	}
	/** Of what the person did, one battle. */
	#begins(): void {
		if (!this.#seeks && Date.now() > this.#mayBegin) throw new Rude("nobody asked for a battle");
		this.#seeks = false;
		this.#goesOn = false;
		this.#mayBegin = 0;
		this.#out.paired(this.person);
	}
	#prepares({ id, name, seeds, sheet }: NonNullable<FarState["prepare"]>): void {
		if (this.#preparing?.id === id) return;
		if ((this.#preparing !== undefined && this.#wasSeeking) || this.#goesOn) {
			// The other one went, and somebody else was there already.
			this.#preparing = undefined;
			this.#seeks = true;
		}
		if (this.#battle?.match.end === null || this.#preparing !== undefined) throw new Rude("two battles at once");
		this.#wasSeeking = this.#seeks;
		this.#begins();
		this.#preparing = { id, name, answered: false };
		// It comes of this, when it is ready.
		this.#mayBegin = Date.now() + LOOKUP_MS + 2 * LATE_MS;
		if (sheet) this.#lookUp(id, seeds).catch((error) => this.#broke(error));
	}
	/** In how long the next one may be looked up. */
	#lookupIn(): number {
		const now = Date.now();
		const { left, at } = this.#lookups;
		const more = Math.min(LOOKUPS, left + (now - at) / LOOKUP_EACH_MS);
		this.#lookups = { left: more, at: now };
		return more >= 1 ? 0 : Math.ceil((1 - more) * LOOKUP_EACH_MS) + 1;
	}
	/** What the creatures of `seeds` are, once for each battle. `null`: they can't be had, and it isn't played. */
	async #lookUp(id: string, seeds: readonly [number, number]): Promise<void> {
		const isStill = () => this.#preparing?.id === id;
		const timers: NodeJS.Timeout[] = [];
		const after = (ms: number) =>
			new Promise<undefined>((done) => {
				timers.push(setTimeout(() => done(undefined), ms));
			});
		const look = async () => {
			// Rivals who went one after another: it waits a little, and isn't refused.
			for (let wait = this.#lookupIn(); wait > 0; wait = this.#lookupIn()) await after(wait);
			if (!isStill()) return undefined;
			this.#lookups.left -= 1;
			return Promise.all([this.#out.draw(seeds[0]), this.#out.draw(seeds[1])]);
		};
		const teams = await Promise.race([look().catch(() => undefined), after(LOOKUP_MS)]);
		for (const timer of timers) clearTimeout(timer);
		if (this.#preparing === undefined || !isStill()) return;
		if (teams !== undefined) this.#looked = { seeds: seeds.join(), teams };
		this.#preparing.answered = teams !== undefined;
		this.#say({ t: "sheet", id, sheet: teams === undefined ? null : sheetOf(teams) });
		this.#out.changed();
	}
	#plays(match: FarMatch): void {
		const battle = this.#battle;
		if (battle?.match.id !== match.id) {
			if (battle?.match.end === null) throw new Rude("two battles at once");
			const teams = this.#teamsOf(match);
			if (!begins(match, knownOf(teams))) throw new Rude("a battle that doesn't begin");
			this.#begins();
			this.#preparing = undefined;
			this.#battle = {
				match,
				teams,
				pick: undefined,
				goneSince: 0,
				turnSince: Date.now(),
				toldAt: Date.now(),
				wasCut: false,
				isLoose: false,
			};
			return;
		}
		// Ended here: only whether there will be another is news.
		if (battle.match.end !== null) {
			battle.match = { ...battle.match, again: { ...match.again, you: match.again.you || battle.match.again.you } };
			return;
		}
		const { turn, pick } = battle.pick ?? { turn: 0, pick: undefined };
		const verdict = follows(battle.match, match, knownOf(battle.teams), {
			pick: turn === battle.match.turn ? pick : undefined,
			goneFor: battle.goneSince === 0 ? 0 : Date.now() - battle.goneSince,
			wasCut: battle.wasCut,
			turnFor: Date.now() - battle.turnSince,
		});
		if (verdict === "wrong") throw new Rude("not by the rules");
		if (verdict === "unseen") battle.isLoose = true;
		// Chosen as the line was cut, it may never have got there.
		if (battle.wasCut && match.end === null && !match.chose && match.turn === turn && pick !== undefined)
			this.#say({ t: "pick", id: match.id, turn, pick });
		if (match.turn !== battle.match.turn) battle.turnSince = Date.now();
		// While the line was cut they may have gone at any moment.
		const { wasCut } = battle;
		battle.wasCut = false;
		battle.goneSince = match.goneAt === 0 ? 0 : battle.goneSince || (wasCut ? battle.toldAt : Date.now());
		battle.toldAt = Date.now();
		if (match.end !== null) this.#ended(battle, match);
		else battle.match = { ...match, chose: match.chose || (match.turn === turn && pick !== undefined) };
	}
	/** The end of it, told once; and it counts if it was played, and seen from the beginning. `gaveUp`: it counts anyway. */
	#ended(battle: Battle, match: FarMatch, gaveUp = false): void {
		battle.match = match;
		const { end, seat, sides, turn } = match;
		if (end === null || (!gaveUp && (battle.isLoose || turn < PLAYED_TURNS))) return;
		this.#out.ended(this.person, {
			...{ rival: sides[seat === 0 ? 1 : 0].name, won: end.winner === seat, why: end.why },
		});
	}
	#teamsOf({ seeds }: FarMatch): Teams {
		// Only those that this Pi looked up and told: nobody makes it look for others.
		// Whose each two are is thrown after that, so they may come the other way round.
		const [one, two] = this.#looked?.teams ?? [];
		if (one !== undefined && two !== undefined) {
			if (this.#looked?.seeds === seeds.join()) return [one, two];
			if (this.#looked?.seeds === [seeds[1], seeds[0]].join()) return [two, one];
		}
		throw new Rude("creatures that were never told");
	}

	/** As the arena's: of one of theirs here, the name in English of an attack, or `""` for its ability. */
	calledOf(creature: number, move: number): string | undefined {
		if (this.#battle === undefined) return undefined;
		const { match, teams } = this.#battle;
		const mine = teams[match.seat].creatures.find(({ art }) => art === `${creature}`);
		return move === -1 ? mine && "" : mine?.moves[move]?.name.en;
	}
	view(): FarView {
		const { on, name } = this.far;
		const lobby = this.#lobby;
		const at = (time: number) => (time === 0 ? 0 : Math.round(time + this.#behind));
		const { match, teams } = this.#battle ?? {};
		return {
			...{ on, name, referee: this.#out.referee(), line: this.line },
			seeking: at(lobby?.seeking ?? 0),
			seekers: (lobby?.seekers ?? []).map(({ key, name }) => ({ person: `${FAR}${key}`, name, level: EVEN_LEVEL })),
			asked: (lobby?.asked ?? []).map(({ key, name, until }) => ({
				...{ person: `${FAR}${key}`, name, level: EVEN_LEVEL, until: at(until) },
			})),
			asking: lobby?.asking == null ? null : { name: lobby.asking.name, until: at(lobby.asking.until) },
			refused: lobby?.refused ?? "",
			preparing: this.#preparing ?? null,
			match: match === undefined || teams === undefined ? null : matchOf(match, teams, at),
			types:
				teams === undefined
					? []
					: Object.entries({ ...teams[0].types, ...teams[1].types }).map(([type, name]) => ({ type, name })),
			theirs:
				match === undefined || teams === undefined
					? []
					: teams[match.seat === 0 ? 1 : 0].creatures.map(({ name }) => name),
		};
	}
}
const knownOf = (teams: Teams): Known => ({
	creatures: [teams[0].creatures, teams[1].creatures],
	chart: teams[0].chart,
});

/** What marks somebody of another Pi among those who look for a battle. */
export const FAR = "far:";

/** The referee's numbers, with this Pi's names and pictures. */
function matchOf(match: FarMatch, teams: Teams, at: (time: number) => number): Match {
	const { seat, sides, seeds: _seeds, happened, end } = match;
	const theirs = seat === 0 ? 1 : 0;
	const chart = teams[0].chart;
	const front = teams[theirs].creatures[sides[theirs].active]!.types;
	const NO_WORDS = { es: "", en: "" };
	const player = (which: 0 | 1): Match["you"] => ({
		...{ name: sides[which].name, machine: false, level: EVEN_LEVEL },
		team: teams[which].creatures.map((creature, slot): Shown => {
			const { name, types, art } = creature;
			return {
				...{ name, types, art, hp: sides[which].hp[slot]!, most: sides[which].most[slot]! },
				active: sides[which].active === slot,
				moves:
					which !== seat
						? []
						: movesOf(creature).map(({ name, type, power, accuracy }) => ({
								...{ name, type, power, accuracy, effect: effectOn(chart, type, front) },
							})),
			};
		}),
	});
	/** Who is out as each thing happens: the event says who comes in, and an attack is of whoever was there. */
	const active: [number, number] = [sides[0].active, sides[1].active];
	for (const { kind, seat, slot } of [...happened].reverse()) if (kind === "in") active[seat] = slot === 0 ? 1 : 0;
	return {
		...{ id: match.id, turn: match.turn, you: player(seat), rival: player(theirs) },
		...{ at: match.at, endsAt: at(match.endsAt), chose: match.chose, goneAt: at(match.goneAt), again: match.again },
		happened: happened.map((each) => {
			const { kind, slot, hit, effect, critical, hp } = each;
			const who = each.seat === seat ? "you" : "rival";
			if (kind === "in") active[each.seat] = slot;
			const none = { name: NO_WORDS, move: NO_WORDS, type: "", you: hp[seat], rival: hp[theirs] };
			const event = { ...none, kind, who, slot, hit, effect, critical } as const;
			if (kind === "in" || kind === "faint") return { ...event, name: teams[each.seat].creatures[slot]!.name };
			if (kind !== "attack") return event;
			const moves = movesOf(teams[each.seat].creatures[active[each.seat]]!);
			const move = moves[each.move] ?? moves[0]!;
			return { ...event, move: move.name, type: move.type };
		}),
		end: end === null ? null : { won: end.winner === seat, why: end.why },
	};
}

export class Far {
	readonly #out: Outside;
	readonly #links = new Map<string, Link>();
	constructor(out: Outside) {
		this.#out = out;
	}
	/** Whoever has the game open now, with what was kept of each. */
	here(people: ReadonlyMap<string, Person["far"]>): void {
		for (const [person, far] of people) {
			let link = this.#links.get(person);
			if (link === undefined) {
				link = new Link(person, far ?? { on: false, name: anyName(Math.random) }, this.#out);
				this.#links.set(person, link);
			}
			if (link.here) continue;
			link.here = true;
			link.settle();
		}
		for (const [person, link] of this.#links) {
			if (people.has(person) || !link.here) continue;
			link.here = false;
			link.settle();
		}
	}
	/** Another referee: whatever there was with the one before is over. */
	refereeChanged(): void {
		for (const link of this.#links.values()) {
			link.stop();
			link.settle();
		}
		this.#out.changed();
	}
	stop(): void {
		for (const link of this.#links.values()) link.stop();
	}
	set(person: string, on: boolean, name: string): boolean {
		const link = this.#links.get(person);
		const clean = cleanName(name);
		// Off is off, whatever is written as a name.
		if (link === undefined || (on && clean === "")) return false;
		link.far = { on, name: clean === "" ? link.far.name : clean };
		if (on) link.renew();
		else {
			// Off in the middle of one is giving it up.
			link.quit();
			link.stop();
		}
		this.#out.save(person, link.far);
		this.#out.changed();
		return true;
	}
	of(person: string): Link | undefined {
		return this.#links.get(person);
	}
	/** What is done in a battle, when it is one of these. */
	act(person: string, id: string, act: "quit" | "again" | "leave" | { turn: number; pick: Pick }): boolean {
		const link = this.#links.get(person);
		if (link === undefined || !link.has(id)) return false;
		if (typeof act === "object") link.choose(act.turn, act.pick);
		else link[act]();
		this.#out.changed();
		return true;
	}
}
