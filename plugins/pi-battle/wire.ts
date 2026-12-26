// What two Pis and the referee between them say to each other: short JSON texts, of identifiers and numbers. The only
// words that travel are the name each person chose. Both ends check everything they get, as it comes from a stranger.
// No dependency: it runs in Pi's server and in the referee.

/** Both ends speak the same one, or they don't play. */
export const PROTOCOL = 1;
/** The longest text each end takes. */
export const MOST_TO_REFEREE = 4096;
export const MOST_TO_PI = 16_384;
/** The same for both: nobody can prove the level that their own Pi tells. */
export const EVEN_LEVEL = 30;

/** Why the referee closes a connection. */
export const CLOSED = {
	old: 4000,
	bad: 4001,
	fast: 4002,
	replaced: 4003,
	/** For today: everybody, or whoever comes from there. */
	full: 4004,
	crowded: 4005,
	unproven: 4006,
	idle: 4007,
} as const;

export const MOST_NAME = 20;
/** Who plays against you when nobody does: nobody else is called so. */
const RESERVED = /^(la )?m[aá]quina$|^(the )?machine$/i;
/**
 * A name as it is shown: Latin letters with their accents, digits, spaces and `-`, `_`, `.`, each as wide as one, none
 * out of sight. `""`: there is none left of it.
 */
export function cleanName(text: unknown): string {
	if (typeof text !== "string") return "";
	const name = text
		.slice(0, 200)
		.normalize("NFC")
		.replace(/[^A-Za-z0-9 _.\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u017f\u1e00-\u1eff-]/g, " ")
		.replace(/ +/g, " ")
		.trim()
		.slice(0, MOST_NAME)
		.trim();
	return /[A-Za-z0-9\u00c0-\u017f\u1e00-\u1eff]/.test(name) && !RESERVED.test(name) ? name : "";
}

export type Pick = "0" | "1" | "2" | "3" | "change";
export type Seat = 0 | 1;

/** `[type, power, accuracy, special, priority, drain]` */
export type MoveSheet = [number, number, number, number, number, number];
export type CreatureSheet = {
	types: number[];
	/** Health, attack, defense, special attack, special defense, speed. */
	stats: number[];
	moves: MoveSheet[];
};
/**
 * What the two teams of a battle are, in numbers: who has them says so, and the referee plays with them only if both say
 * the same. `chart`: `[attacking type, defending type, how much]`, each that isn't 1.
 */
export type Sheet = { teams: [CreatureSheet[], CreatureSheet[]]; chart: [number, number, number][] };

export type ToReferee =
	| { t: "hello"; v: number; key: string; proof: string; name: string }
	| { t: "seek"; on: boolean }
	| { t: "ask"; to: string }
	| { t: "answer"; to: string; yes: boolean }
	| { t: "sheet"; id: string; sheet: Sheet | null }
	| { t: "pick"; id: string; turn: number; pick: Pick }
	/** Out of one being got ready, or giving up. */
	| { t: "quit"; id: string }
	| { t: "again"; id: string }
	| { t: "leave"; id: string };

export type FarEvent = {
	kind: "late" | "in" | "attack" | "faint";
	seat: Seat;
	slot: number;
	move: number;
	hit: boolean;
	effect: number;
	critical: boolean;
	hp: [number, number];
};
export type FarSide = { name: string; active: number; hp: number[]; most: number[] };
export type FarMatch = {
	id: string;
	/** Yours. */
	seat: Seat;
	seeds: [number, number];
	turn: number;
	sides: [FarSide, FarSide];
	happened: FarEvent[];
	at: number;
	endsAt: number;
	chose: boolean;
	goneAt: number;
	end: null | { winner: Seat; why: "fainted" | "tired" | "left" | "gaveUp" };
	again: { you: boolean; rival: boolean; there: boolean };
};
export type FarPlayer = { key: string; name: string };
/** `unready`: the creatures couldn't be had in both Pis; `wait`: too many challenges in a row. */
const REFUSED = ["", "no", "silent", "gone", "unready", "wait"] as const;
export type FarState = {
	t: "state";
	/** The referee's clock, that its other times go by. */
	now: number;
	seeking: number;
	seekers: FarPlayer[];
	asked: (FarPlayer & { until: number })[];
	asking: null | { name: string; until: number };
	/** How the last one asked for came to nothing. */
	refused: (typeof REFUSED)[number];
	/** Paired: whoever gets `sheet` asked for says what the creatures of these seeds are. */
	prepare: null | { id: string; name: string; seeds: [number, number]; sheet: boolean };
	match: null | FarMatch;
};
export type ToPi = { t: "nonce"; v: number; nonce: string } | FarState;

/** What whoever holds a key signs to prove it: of this connection, with this referee, and for nothing else. */
export const proofText = (host: string, nonce: string, key: string): string =>
	`ram4.battle/${PROTOCOL}\n${host}\n${nonce}\n${key}`;

/* What comes in, checked. Each answers the value rebuilt with only what it may have, or `undefined`. */

type Raw = Record<string, unknown>;
const isRaw = (value: unknown): value is Raw => typeof value === "object" && value !== null && !Array.isArray(value);
const whole = (value: unknown, least: number, most: number): value is number =>
	Number.isInteger(value) && (value as number) >= least && (value as number) <= most;
/** A time, or a turn: never so big that a sum with it isn't exact. */
const count = (value: unknown): value is number => whole(value, 0, 9e15);
const isId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);
const isKey = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
const isPick = (value: unknown): value is Pick => typeof value === "string" && /^([0-3]|change)$/.test(value);
const isSeat = (value: unknown): value is Seat => value === 0 || value === 1;
function every<T>(value: unknown, most: number, read: (each: unknown) => T | undefined): T[] | undefined {
	if (!Array.isArray(value) || value.length > most) return undefined;
	const all = value.map(read);
	return all.includes(undefined) ? undefined : (all as T[]);
}
function two<T>(value: unknown, read: (each: unknown) => T | undefined): [T, T] | undefined {
	const all = every(value, 2, read);
	return all?.length === 2 ? (all as [T, T]) : undefined;
}
const number = (least: number, most: number) => (value: unknown) => (whole(value, least, most) ? value : undefined);
const TYPE = number(1, 64);
const EFFECTS = [0, 0.5, 2];

function readMove(value: unknown): MoveSheet | undefined {
	if (!Array.isArray(value) || value.length !== 6) return undefined;
	const [type, power, accuracy, special, priority, drain] = value as unknown[];
	return whole(type, 1, 64) &&
		whole(power, 1, 120) &&
		whole(accuracy, 1, 100) &&
		whole(special, 0, 1) &&
		whole(priority, -7, 7) &&
		whole(drain, -100, 100)
		? [type, power, accuracy, special, priority, drain]
		: undefined;
}
function readCreature(value: unknown): CreatureSheet | undefined {
	if (!isRaw(value)) return undefined;
	const [types, stats, moves] = [
		every(value.types, 2, TYPE),
		every(value.stats, 6, number(1, 255)),
		every(value.moves, 4, readMove),
	];
	return types === undefined || types.length === 0 || stats?.length !== 6 || moves === undefined
		? undefined
		: { types, stats, moves };
}
export function readSheet(value: unknown): Sheet | undefined {
	if (!isRaw(value)) return undefined;
	const teams = two(value.teams, (team) => two(team, readCreature));
	const chart = every(value.chart, 64, (each) => {
		if (!Array.isArray(each) || each.length !== 3) return undefined;
		const [from, on, effect] = each as unknown[];
		return whole(from, 1, 64) && whole(on, 1, 64) && EFFECTS.includes(effect as number)
			? ([from, on, effect] as [number, number, number])
			: undefined;
	});
	return teams === undefined || chart === undefined ? undefined : { teams, chart };
}

function parsed(text: unknown, most: number): Raw | undefined {
	if (typeof text !== "string" || text.length > most) return undefined;
	try {
		const value: unknown = JSON.parse(text);
		return isRaw(value) ? value : undefined;
	} catch {
		return undefined;
	}
}

export function readToReferee(text: unknown): ToReferee | undefined {
	const raw = parsed(text, MOST_TO_REFEREE);
	if (raw === undefined) return undefined;
	const { t, id, to } = raw;
	switch (t) {
		case "hello": {
			const { v, key, proof, name } = raw;
			return count(v) && isKey(key) && typeof proof === "string" && /^[A-Za-z0-9_-]{86}$/.test(proof)
				? { t, v, key, proof, name: cleanName(name) }
				: undefined;
		}
		case "seek":
			return typeof raw.on === "boolean" ? { t, on: raw.on } : undefined;
		case "ask":
			return isKey(to) ? { t, to } : undefined;
		case "answer":
			return isKey(to) && typeof raw.yes === "boolean" ? { t, to, yes: raw.yes } : undefined;
		case "sheet": {
			const sheet = raw.sheet === null ? null : readSheet(raw.sheet);
			return isId(id) && sheet !== undefined ? { t, id, sheet } : undefined;
		}
		case "pick":
			return isId(id) && count(raw.turn) && isPick(raw.pick) ? { t, id, turn: raw.turn, pick: raw.pick } : undefined;
		case "quit":
		case "again":
		case "leave":
			return isId(id) ? { t, id } : undefined;
		default:
			return undefined;
	}
}

const HEALTH = number(0, 2000);
const readPlayer = (value: unknown): FarPlayer | undefined => {
	if (!isRaw(value) || !isKey(value.key)) return undefined;
	const name = cleanName(value.name);
	return name === "" ? undefined : { key: value.key, name };
};
function readSide(value: unknown): FarSide | undefined {
	if (!isRaw(value) || !isSeat(value.active)) return undefined;
	const [name, hp, most] = [cleanName(value.name), two(value.hp, HEALTH), two(value.most, HEALTH)];
	return name === "" || hp === undefined || most === undefined || most.includes(0)
		? undefined
		: { name, active: value.active, hp, most };
}
function readEvent(value: unknown): FarEvent | undefined {
	if (!isRaw(value)) return undefined;
	const { kind, seat, slot, move, hit, effect, critical } = value;
	const hp = two(value.hp, HEALTH);
	return (kind === "late" || kind === "in" || kind === "attack" || kind === "faint") &&
		isSeat(seat) &&
		isSeat(slot) &&
		whole(move, 0, 3) &&
		typeof hit === "boolean" &&
		typeof critical === "boolean" &&
		[0, 0.25, 0.5, 1, 2, 4].includes(effect as number) &&
		hp !== undefined
		? { kind, seat, slot, move, hit, effect: effect as number, critical, hp }
		: undefined;
}
const SEED = number(0, 2 ** 31);
function readMatch(raw: unknown): FarMatch | undefined {
	if (!isRaw(raw)) return undefined;
	const { id, seat, turn, at, endsAt, chose, goneAt, end, again } = raw;
	const [seeds, sides, happened] = [
		two(raw.seeds, SEED),
		two(raw.sides, readSide),
		every(raw.happened, 12, readEvent),
	];
	if (seeds === undefined || sides === undefined || happened === undefined) return undefined;
	if (!isId(id) || !isSeat(seat) || !whole(turn, 1, 1000)) return undefined;
	if (!count(at) || !count(endsAt) || !count(goneAt) || typeof chose !== "boolean" || !isRaw(again)) return undefined;
	let over: FarMatch["end"] = null;
	if (end !== null) {
		if (!isRaw(end) || !isSeat(end.winner)) return undefined;
		const { winner, why } = end;
		if (why !== "fainted" && why !== "tired" && why !== "left" && why !== "gaveUp") return undefined;
		over = { winner, why };
	}
	return {
		...{ id, seat, seeds, turn, sides, happened, at, endsAt, chose, goneAt, end: over },
		again: { you: again.you === true, rival: again.rival === true, there: again.there === true },
	};
}

export function readToPi(text: unknown): ToPi | undefined {
	const raw = parsed(text, MOST_TO_PI);
	if (raw === undefined) return undefined;
	if (raw.t === "nonce")
		return isId(raw.nonce) && count(raw.v) ? { t: "nonce", v: raw.v, nonce: raw.nonce } : undefined;
	if (raw.t !== "state") return undefined;
	const { now, seeking, refused } = raw;
	const seekers = every(raw.seekers, 50, readPlayer);
	const asked = every(raw.asked, 50, (each) => {
		const player = readPlayer(each);
		const until = (each as Raw).until;
		return player === undefined || !count(until) ? undefined : { ...player, until };
	});
	if (!count(now) || !count(seeking) || seekers === undefined || asked === undefined) return undefined;
	const why = REFUSED.find((each) => each === refused);
	if (why === undefined) return undefined;
	const state: FarState = {
		t: "state",
		now,
		seeking,
		seekers,
		asked,
		asking: null,
		refused: why,
		prepare: null,
		match: null,
	};
	if (raw.asking !== null) {
		if (!isRaw(raw.asking) || !count(raw.asking.until)) return undefined;
		state.asking = { name: cleanName(raw.asking.name), until: raw.asking.until };
	}
	if (raw.prepare !== null) {
		if (!isRaw(raw.prepare)) return undefined;
		const { id, sheet, name } = raw.prepare;
		const seeds = two(raw.prepare.seeds, SEED);
		if (!isId(id) || typeof sheet !== "boolean" || seeds === undefined) return undefined;
		state.prepare = { id, name: cleanName(name), seeds, sheet };
	}
	if (raw.match !== null) {
		const match = readMatch(raw.match);
		if (match === undefined) return undefined;
		state.match = match;
	}
	return state;
}
