// Playing with people of other Pis, as Pi's server does it: a line to the referee for each person who turned it on, and
// only while they have the game open. It sends the name they chose, whether they play with PokéAPI's, and what they
// play; and shows what comes back with this Pi's own creatures, by their numbers.
import { webcrypto } from "node:crypto";
import { WebSocket } from "@earendil-works/pi-roam/v1/server";
import type { FarView, Match, Shown } from "./contract.ts";
import { Cancelled, type Team } from "./dex.ts";
import { type Creature, effectOn, movesOf } from "./engine.ts";
import { OWN_CHART, OWN_TYPES, ownTeam } from "./own.ts";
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

/** A reload of the page takes less. */
const BLINK_MS = 5_000;
const HANDSHAKE_MS = 10_000;
/** The referee waits a little more than this. */
const LOOKUP_MS = 40_000;
const PING_MS = 25_000;
const AGAIN_MS = [1_000, 2_000, 5_000, 10_000, 20_000] as const;
const FULL_MS = 15 * 60_000;

/** Names to begin with: nobody's own. */
const NAMES = ["Ovillo", "Bichito", "Pibot", "Nubarron"] as const;
export const anyName = (random: () => number): string =>
	`${NAMES[Math.floor(random() * NAMES.length)]} ${100 + Math.floor(random() * 9900)}`;

/** Where a referee is, as the owner writes it; `undefined`: it is no address of one. Never without a lock but here. */
export function refereeAddress(text: string): string | undefined {
	try {
		const url = new URL(text.trim().replace(/^http/, "ws"));
		const here = url.hostname === "127.0.0.1" || url.hostname === "localhost";
		if (url.protocol !== "wss:" && !(url.protocol === "ws:" && here)) return undefined;
		if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") return undefined;
		return `${url.protocol}//${url.host}`;
	} catch {
		return undefined;
	}
}

const { subtle } = webcrypto;
/** A pair of keys as one text, to keep it while a battle lasts. */
type Key = { readonly name: string; readonly secret: string; prove(text: string): Promise<string> };
async function keyOf(kept?: string): Promise<Key> {
	const jwk =
		kept === undefined
			? await subtle.exportKey(
					"jwk",
					((await subtle.generateKey("Ed25519", true, ["sign", "verify"])) as webcrypto.CryptoKeyPair).privateKey,
				)
			: (JSON.parse(kept) as webcrypto.JsonWebKey);
	const secret = await subtle.importKey("jwk", jwk, "Ed25519", false, ["sign"]);
	return {
		...{ name: jwk.x!, secret: JSON.stringify(jwk) },
		prove: async (text) =>
			Buffer.from(await subtle.sign("Ed25519", secret, new TextEncoder().encode(text))).toString("base64url"),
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

export type Outside = {
	/** Two of PokéAPI's by a seed; rejects when they can't be had whole. */
	readonly draw: (seed: number) => Promise<Team>;
	readonly api: () => boolean;
	readonly referee: () => string;
	readonly save: (person: string, far: NonNullable<Person["far"]>) => void;
	/** They were paired: they look for nobody here any more. */
	readonly paired: (person: string) => void;
	readonly ended: (
		person: string,
		how: { rival: string; won: boolean; why: NonNullable<FarMatch["end"]>["why"] },
	) => void;
	readonly changed: () => void;
	/** Something went wrong where nobody waits for it: it is told, and Pi goes on. */
	readonly failed: (error: unknown) => void;
};
type Line = "off" | "connecting" | "on" | "down" | "old" | "full" | "crowded";
type Teams = readonly [Team, Team];

class Link {
	readonly person: string;
	readonly #out: Outside;
	far: NonNullable<Person["far"]>;
	line: Line = "off";
	here = false;
	state: FarState | undefined;
	/** The server's clock less the referee's. */
	#behind = 0;
	/** What the person wants, for when the line comes back. */
	#seeks = false;
	#socket: WebSocket | undefined;
	#key: Key | undefined;
	#tries = 0;
	#timer: NodeJS.Timeout | undefined;
	#leaving: NodeJS.Timeout | undefined;
	#ping: NodeJS.Timeout | undefined;
	readonly #teams = new Map<string, { teams: Teams | undefined }>();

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
	#broke(error: unknown): void {
		this.#out.failed(error);
		this.#socket?.terminate();
	}
	/** Opens or closes the line, by what there is now. */
	settle(): void {
		clearTimeout(this.#leaving);
		const wanted = this.far.on && this.#out.referee() !== "";
		if (wanted && this.here) {
			if (this.#socket === undefined && this.#timer === undefined && this.line !== "old")
				this.#safely(() => this.#open());
			// What was being looked up was called off when the page went.
			const prepare = this.state?.prepare;
			if (prepare?.sheet === true) this.#lookUp(prepare.id, prepare.seeds).catch((error) => this.#broke(error));
		} else if (!wanted) this.stop();
		else if (this.#socket !== undefined || this.#timer !== undefined)
			this.#leaving = setTimeout(() => this.#safely(() => this.stop()), BLINK_MS);
	}
	/** Another address, name or set: a new line, unless a battle is going on. */
	renew(): void {
		if (this.busy) return;
		const seeks = this.#seeks;
		this.stop();
		this.#seeks = seeks;
		this.settle();
	}
	stop(): void {
		for (const timer of [this.#timer, this.#leaving, this.#ping]) clearTimeout(timer);
		this.#timer = undefined;
		const socket = this.#socket;
		this.#socket = undefined;
		socket?.close(1000);
		this.line = "off";
		this.state = undefined;
		this.#seeks = false;
		this.#tries = 0;
		this.#key = undefined;
	}
	/** A battle, or one being got ready. */
	get busy(): boolean {
		return this.state?.prepare != null || this.state?.match?.end === null;
	}

	say(said: ToReferee): void {
		if (this.#socket?.readyState === WebSocket.OPEN && this.line === "on") this.#socket.send(JSON.stringify(said));
	}
	seek(on: boolean): void {
		this.#seeks = on;
		this.say({ t: "seek", on });
		// It was closed for being idle: there is a reason now.
		if (on && this.line === "off") this.settle();
	}
	/** Out of a battle whose referee can't be reached: here it is over; there, whoever goes loses. */
	forget(): void {
		this.#keep(undefined);
		this.stop();
		this.settle();
	}
	#keep(match: NonNullable<Person["far"]>["match"]): void {
		if (match?.id === this.far.match?.id) return;
		const { on, name } = this.far;
		this.far = { on, name, ...(match === undefined ? {} : { match }) };
		this.#out.save(this.person, this.far);
	}

	#open(): void {
		this.line = this.#tries === 0 ? "connecting" : "down";
		const address = this.#out.referee();
		const socket = new WebSocket(`${address}/v1`, {
			...{
				handshakeTimeout: HANDSHAKE_MS,
				maxPayload: MOST_TO_PI,
				perMessageDeflate: false,
				followRedirects: false,
			},
		});
		this.#socket = socket;
		const isOurs = () => this.#socket === socket;
		let alive = true;
		socket.on("pong", () => {
			alive = true;
		});
		socket.on("open", () => {
			clearInterval(this.#ping);
			// A line that was cut says nothing: without an answer it is closed, and opened again.
			this.#ping = setInterval(() => {
				if (!alive || socket.readyState !== WebSocket.OPEN) {
					socket.terminate();
					return;
				}
				alive = false;
				this.#safely(() => socket.ping());
			}, PING_MS);
		});
		// What went wrong comes with the close; it is told there.
		socket.on("error", () => undefined);
		socket.on("message", (data: Buffer, isBinary: boolean) => {
			if (!isOurs()) return;
			this.#safely(() => {
				const said = isBinary ? undefined : readToPi(data.toString());
				if (said === undefined) socket.close(CLOSED.bad);
				else if (said.t === "nonce") {
					if (said.v === PROTOCOL)
						this.#prove(socket, new URL(address).host, said.nonce).catch((error) => this.#broke(error));
					else socket.close(CLOSED.old);
				} else this.#told(said);
			});
		});
		socket.on("close", (code: number) => {
			if (!isOurs()) return;
			clearInterval(this.#ping);
			this.#socket = undefined;
			this.#safely(() => this.#closed(code));
		});
		this.#out.changed();
	}
	async #prove(socket: WebSocket, host: string, nonce: string): Promise<void> {
		// A new one each time, so nobody can tell who comes back; the same while a battle needs it.
		const match = this.far.match;
		this.#key ??= await keyOf(match?.secret).catch(() => {
			// The one kept can't be read: that battle is lost, and nothing else.
			this.#keep(undefined);
			return keyOf();
		});
		const { name: key, prove } = this.#key;
		const proof = await prove(proofText(host, nonce, key));
		if (this.#socket !== socket || socket.readyState !== WebSocket.OPEN) return;
		socket.send(JSON.stringify({ t: "hello", v: PROTOCOL, key, proof, name: this.far.name, api: this.#out.api() }));
		this.line = "on";
		this.#tries = 0;
		if (this.#seeks) this.seek(true);
	}
	#closed(code: number): void {
		const playing = this.state?.match?.end === null;
		if (!playing) this.state = undefined;
		const wait = AGAIN_MS[Math.min(this.#tries, AGAIN_MS.length - 1)]!;
		this.#tries++;
		this.line =
			code === CLOSED.old ? "old" : code === CLOSED.full ? "full" : code === CLOSED.crowded ? "crowded" : "down";
		if (this.line === "full") this.#seeks = false;
		if (code === CLOSED.idle) {
			this.line = "off";
			this.#tries = 0;
			this.#out.changed();
			return;
		}
		// Another version won't be this one by asking again; nor idle, until the person does something.
		if (this.line !== "old") {
			const later = this.line === "full" ? FULL_MS : wait * (0.8 + Math.random() * 0.4);
			this.#timer = setTimeout(() => {
				this.#timer = undefined;
				this.#safely(() => this.settle());
			}, later);
		}
		this.#out.changed();
	}

	#told(state: FarState): void {
		this.state = state;
		this.#behind = Date.now() - state.now;
		const { prepare, match } = state;
		if (prepare !== null || match !== null) this.#seeks = false;
		if (prepare !== null || match?.end === null) this.#out.paired(this.person);
		if (prepare?.sheet === true) this.#lookUp(prepare.id, prepare.seeds).catch((error) => this.#broke(error));
		if (match === null) this.#keep(undefined);
		else if (match.end === null) this.#keep({ id: match.id, secret: this.#key!.secret });
		else if (this.far.match?.id === match.id) {
			const { end, seat, sides } = match;
			this.#keep(undefined);
			this.#out.ended(this.person, {
				rival: sides[seat === 0 ? 1 : 0].name,
				won: end.winner === seat,
				why: end.why,
			});
		}
		if (match !== null) this.#teamsOf(match.set, match.seeds);
		this.#out.changed();
	}
	async #lookUp(id: string, seeds: readonly [number, number]): Promise<void> {
		const key = `api ${seeds.join()}`;
		// Told again of the same one, it is on its way.
		if (this.#teams.has(`${id} asked`)) return;
		this.#teams.set(`${id} asked`, { teams: undefined });
		let timer: NodeJS.Timeout | undefined;
		let isOff = false;
		const teams = await Promise.race([
			Promise.all([this.#out.draw(seeds[0]), this.#out.draw(seeds[1])]).catch((error: unknown) => {
				isOff = error instanceof Cancelled;
				return undefined;
			}),
			new Promise<undefined>((done) => {
				timer = setTimeout(() => done(undefined), LOOKUP_MS);
			}),
		]);
		clearTimeout(timer);
		// The page was closed, or reloaded: whoever comes back in time has them looked up again.
		if (isOff && this.#out.api()) {
			this.#teams.delete(`${id} asked`);
			return;
		}
		if (teams !== undefined) this.#teams.set(key, { teams });
		this.say({ t: "sheet", id, sheet: teams === undefined ? null : sheetOf(teams) });
	}
	/** The creatures of a battle, known by its seeds; `undefined` while they are looked up again. */
	#teamsOf(set: FarMatch["set"], seeds: readonly [number, number]): Teams | undefined {
		const key = `${set} ${seeds.join()}`;
		const before = this.#teams.get(key);
		if (before !== undefined) return before.teams;
		// The last ones are enough.
		if (this.#teams.size > 6) this.#teams.clear();
		const own = (seed: number): Team => ({ creatures: ownTeam(seed), types: { ...OWN_TYPES }, chart: OWN_CHART });
		const teams: Teams | undefined = set === "own" ? [own(seeds[0]), own(seeds[1])] : undefined;
		this.#teams.set(key, { teams });
		if (teams === undefined)
			Promise.all([this.#out.draw(seeds[0]), this.#out.draw(seeds[1])])
				.then(
					(found) => {
						this.#teams.set(key, { teams: found });
						this.#out.changed();
					},
					() => this.#teams.delete(key),
				)
				.catch(this.#out.failed);
		return teams;
	}

	view(): FarView {
		const { on, name } = this.far;
		const state = this.state;
		const at = (time: number) => (time === 0 ? 0 : Math.round(time + this.#behind));
		const match = state?.match ?? null;
		const teams = match === null ? undefined : this.#teamsOf(match.set, match.seeds);
		return {
			...{ on, name, referee: this.#out.referee(), line: this.line },
			seeking: at(state?.seeking ?? 0),
			seekers: (state?.seekers ?? []).map(({ key, name }) => ({ person: `${FAR}${key}`, name, level: EVEN_LEVEL })),
			asked: (state?.asked ?? []).map(({ key, name, until }) => ({
				...{ person: `${FAR}${key}`, name, level: EVEN_LEVEL, until: at(until) },
			})),
			asking: state?.asking == null ? null : { name: state.asking.name, until: at(state.asking.until) },
			refused: state?.refused ?? "",
			preparing:
				state?.prepare != null
					? { id: state.prepare.id, name: state.prepare.name }
					: match !== null && teams === undefined
						? { id: match.id, name: match.sides[match.seat === 0 ? 1 : 0].name }
						: null,
			match: match === null || teams === undefined ? null : matchOf(match, teams, at),
			set: match?.set ?? "",
			types:
				teams === undefined
					? []
					: Object.entries({ ...teams[0].types, ...teams[1].types }).map(([type, name]) => ({ type, name })),
			theirs:
				match === null || teams === undefined
					? []
					: teams[match.seat === 0 ? 1 : 0].creatures.map(({ name }) => name),
		};
	}
}

/** What marks somebody of another Pi among those who look for a battle. */
export const FAR = "far:";

/** The referee's numbers, with this Pi's names and pictures. */
function matchOf(match: FarMatch, teams: Teams, at: (time: number) => number): Match {
	const { seat, sides, seeds: _seeds, set: _set, happened, end } = match;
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
	/** Another referee, or other creatures. */
	renew(): void {
		for (const link of this.#links.values()) link.renew();
		this.#out.changed();
	}
	stop(): void {
		for (const link of this.#links.values()) link.stop();
	}
	set(person: string, on: boolean, name: string): boolean {
		const link = this.#links.get(person);
		const clean = cleanName(name);
		if (link === undefined || clean === "") return false;
		link.far = { ...link.far, on, name: clean };
		this.#out.save(person, link.far);
		link.renew();
		this.#out.changed();
		return true;
	}
	of(person: string): Link | undefined {
		return this.#links.get(person);
	}
	/** What is done in a battle, when it is one of these. */
	act(person: string, id: string, act: "quit" | "again" | "leave" | { turn: number; pick: Pick }): boolean {
		const link = this.#links.get(person);
		if (link?.state === undefined || (link.state.match?.id !== id && link.state.prepare?.id !== id)) return false;
		if (typeof act === "object") link.say({ t: "pick", id, ...act });
		else if (link.line !== "on" && act !== "again") link.forget();
		else link.say({ t: act, id });
		this.#out.changed();
		return true;
	}
}
