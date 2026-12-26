// The creatures of PokéAPI: asked for by Pi's server while somebody plays, one request at a time
// and each only once, and kept in Pi's cache folder, never here. https://pokeapi.co/docs/v2#fairuse
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PICTURE_KINDS, type PictureKind } from "./contract.ts";
import { type Chart, type Creature, dicer, type Move, type Stats, type Words } from "./engine.ts";

const API = "https://pokeapi.co/api/v2";
const PICTURES = { origin: "https://raw.githubusercontent.com", folder: "/PokeAPI/sprites/" } as const;
const AGENT = "pi-battle (https://github.com/ram4-dev/rstack-pi-roam-plugins)";
const FIRST = 151;
const TYPES = 18;
const GAP_MS = 100;
const PATIENCE_MS = 10_000;
/** And until it begins to answer: with no network, somebody is waiting to be told. */
const ANSWER_MS = 4_000;
/** After it could not be reached, how long it isn't asked again. */
const REST_MS = 60_000;
/** The biggest answer there is today is under a quarter of it. */
const MOST_JSON = 3_000_000;
const MOST_PICTURE = 500_000;
/** The longest that is told of an ability or an attack; there is none over half of it today. */
const MOST_ABOUT = 300;
/** So many answers in a row that say nothing, and it isn't PokéAPI who answers. */
const MOST_WRONG = 3;
/** Those that cost what this game doesn't charge for (falling with it, a turn to rest) are left out by their power. */
const MOST_POWER = 120;
/** Under it, only for who knows nothing better. */
const LEAST_POWER = 40;
const MOVES = 4;
const WHOLE = "whole.json";
/** Two of them, together: neither a pair that can't win nor one that can't lose. The sum of their six stats. */
const PAIR = [700, 1040] as const;

/** Two creatures, and what their types are called and do. */
export type Team = { creatures: Creature[]; types: Record<string, Words>; chart: Chart };

type Species = {
	name: string;
	types: string[];
	stats: Stats;
	ability: string;
	moves: string[];
	pictures: Partial<Record<PictureKind, string>>;
};
type Type = { id: string; name: Words; double: string[]; half: string[]; none: string[]; moves: string[] };
/** What it is, in words; `""`, not told in that language. Left out: kept before these were. */
type Told = { about?: Words };
type Named = Words & Told;
type Attack = Move & Told & { damages: boolean };
type Raw = Record<string, unknown>;

const NO_WORDS: Words = { es: "", en: "" };

/** Something can't be had now, for whatever reason. */
export class Unreachable extends Error {}
/** Nobody wants it any more. */
export class Cancelled extends Unreachable {}
/** An answer, or a file kept, that isn't what it should be. */
class Wrong extends Error {}

/* What comes in, from the API or from the cache: taken only if it is whole. Each throws `Wrong` otherwise. */

const isRaw = (value: unknown): value is Raw => typeof value === "object" && value !== null && !Array.isArray(value);
function raw(value: unknown): Raw {
	if (!isRaw(value)) throw new Wrong("not an object");
	return value;
}
function list(value: unknown, most = 2000): unknown[] {
	if (!Array.isArray(value) || value.length > most) throw new Wrong("not a list");
	return value;
}
/** A name of the API's: it goes in an address and in a file's name. */
function slug(value: unknown): string {
	if (typeof value !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(value)) throw new Wrong("not a name");
	return value;
}
function whole(value: unknown, least: number, most: number): number {
	if (!Number.isInteger(value) || (value as number) < least || (value as number) > most)
		throw new Wrong("not a number");
	return value as number;
}
function text(value: unknown): string {
	if (typeof value !== "string" || value.trim() === "" || value.length > 80) throw new Wrong("not a text");
	return value;
}
const named = (value: unknown): string => slug(raw(value).name);
/** The parts an answer may lack. */
const under = (value: unknown, ...path: string[]): unknown =>
	path.reduce<unknown>((at, key) => (isRaw(at) ? at[key] : undefined), value);

/** `fetch-me` as "Fetch Me", where it has no name in words. */
const spelled = (id: string) =>
	id.replace(/(^|-)(\w)/g, (_all, dash: string, letter: string) => (dash && " ") + letter.toUpperCase());
function wordsOf(answer: Raw): Words {
	const names = list(answer.names).map(raw);
	const inLanguage = (...languages: string[]) => {
		for (const language of languages)
			for (const each of names) if (under(each.language, "name") === language) return text(each.name);
		return undefined;
	};
	const en = inLanguage("en") ?? spelled(slug(answer.name));
	return { es: inLanguage("es", "es-419") ?? en, en };
}
/**
 * A description in one line, without the breaks of the screens it was written for. One too long, or that isn't a text, is
 * none: nothing is played with it, so it spoils nothing else.
 */
function line(value: unknown): string {
	if (typeof value !== "string") return "";
	const said = value
		.replace(/\u00ad\s*/g, "")
		.replace(/[\s\p{Cc}]+/gu, " ")
		.trim();
	return said.length > MOST_ABOUT ? "" : said;
}
/**
 * What it is told to be, that many times over the years. The one told most times, and of those the last: a last one alone
 * may only say that it isn't used any more.
 */
function aboutOf(answer: Raw): Words {
	const told = answer.flavor_text_entries;
	const all = Array.isArray(told) ? told.slice(0, 2000).filter(isRaw) : [];
	const inLanguage = (language: string): string => {
		const times = new Map<string, number>();
		for (const each of all) {
			if (under(each.language, "name") !== language) continue;
			const said = line(each.flavor_text);
			if (said !== "") times.set(said, (times.get(said) ?? 0) + 1);
		}
		const most = Math.max(0, ...times.values());
		return [...times].findLast(([, count]) => count === most)?.[0] ?? "";
	};
	return { es: inLanguage("es") || inLanguage("es-419"), en: inLanguage("en") };
}
const namedOf = (answer: Raw): Named => ({ ...wordsOf(answer), about: aboutOf(answer) });
const STAT_NAMES: Readonly<Record<string, keyof Stats>> = {
	...{ hp: "hp", attack: "atk", defense: "def", speed: "spe" },
	...{ "special-attack": "spa", "special-defense": "spd" },
};
/** Where a picture is, if it is among PokéAPI's: spelled as it will be asked for, so no `..` goes out of there. */
function pictureUrl(value: unknown): string | undefined {
	if (typeof value !== "string" || !URL.canParse(value)) return undefined;
	const { origin, pathname, search, hash, username } = new URL(value);
	const known = origin === PICTURES.origin && pathname.startsWith(PICTURES.folder) && !pathname.includes("%");
	return known && search === "" && hash === "" && username === "" ? `${origin}${pathname}` : undefined;
}

function speciesOf(answer: Raw): Species {
	const stats: Partial<Stats> = {};
	for (const each of list(answer.stats).map(raw)) {
		const name = STAT_NAMES[named(each.stat)];
		if (name !== undefined) stats[name] = whole(each.base_stat, 1, 255);
	}
	const still = answer.sprites;
	const moving = under(still, "versions", "generation-v", "black-white", "animated");
	const pictures: Species["pictures"] = {};
	const add = (kind: PictureKind, ...urls: unknown[]) => {
		const url = urls.map(pictureUrl).find((each) => each !== undefined);
		if (url !== undefined) pictures[kind] = url;
	};
	add("front", under(moving, "front_default"), under(still, "front_default"));
	add("back", under(moving, "back_default"), under(still, "back_default"), under(still, "front_default"));
	add("front-still", under(still, "front_default"));
	add("back-still", under(still, "back_default"), under(still, "front_default"));
	const abilities = list(answer.abilities).map(raw);
	const ability = abilities.find((each) => each.is_hidden !== true) ?? abilities[0];
	return isSpecies({
		...{ name: slug(answer.name), types: list(answer.types).map((each) => named(raw(each).type)), stats, pictures },
		ability: ability === undefined ? "" : named(ability.ability),
		moves: list(answer.moves).map((each) => named(raw(each).move)),
	});
}
function typeOf(answer: Raw): Type {
	const to = (key: string) => list(raw(answer.damage_relations)[key]).map(named);
	return {
		...{ id: slug(answer.name), name: wordsOf(answer), moves: list(answer.moves).map(named) },
		...{ double: to("double_damage_to"), half: to("half_damage_to"), none: to("no_damage_to") },
	};
}
function attackOf(answer: Raw): Attack {
	const power = whole(answer.power ?? 0, 0, 1000);
	return {
		...{ name: wordsOf(answer), type: named(answer.type), power },
		// None told: it never misses.
		...{ accuracy: whole(answer.accuracy ?? 100, 1, 100), special: named(answer.damage_class) === "special" },
		priority: whole(answer.priority ?? 0, -10, 10),
		drain: whole(under(answer, "meta", "drain") ?? 0, -100, 100),
		damages: power > 0 && power <= MOST_POWER,
		about: aboutOf(answer),
	};
}

/* The same for what was kept: a file may be cut, old, or somebody else's. */

const slugs = (value: unknown) => list(value).map(slug);
function isWords(value: unknown): Words {
	const { es, en } = raw(value);
	return { es: text(es), en: text(en) };
}
function isTold(value: Raw): Told {
	// Another shape: as if it hadn't been kept.
	if (!isRaw(value.about)) return {};
	const { es, en } = value.about;
	return { about: { es: line(es), en: line(en) } };
}
const isNamed = (value: unknown): Named => ({ ...isWords(value), ...isTold(raw(value)) });
function isSpecies(value: unknown): Species {
	const { name, types, stats, ability, moves, pictures } = raw(value);
	const stat = (key: keyof Stats) => whole(raw(stats)[key], 1, 255);
	const known: Species["pictures"] = {};
	for (const kind of PICTURE_KINDS) {
		const url = raw(pictures)[kind];
		if (url === undefined) continue;
		if (pictureUrl(url) !== url) throw new Wrong("not a picture's address");
		known[kind] = url as string;
	}
	const its = slugs(types);
	if (its.length < 1 || its.length > 2) throw new Wrong("no type");
	return {
		...{ name: slug(name), types: its, moves: slugs(moves), ability: ability === "" ? "" : slug(ability) },
		stats: {
			...{ hp: stat("hp"), atk: stat("atk"), def: stat("def") },
			...{ spa: stat("spa"), spd: stat("spd"), spe: stat("spe") },
		},
		pictures: known,
	};
}
function isType(value: unknown): Type {
	const { id, name, double, half, none, moves } = raw(value);
	return {
		...{ id: slug(id), name: isWords(name), moves: slugs(moves) },
		...{ double: slugs(double), half: slugs(half), none: slugs(none) },
	};
}
function isAttack(value: unknown): Attack {
	const { name, type, power, accuracy, special, priority, drain, damages } = raw(value);
	if (typeof special !== "boolean" || typeof damages !== "boolean") throw new Wrong("not an attack");
	return {
		...{ name: isWords(name), type: slug(type), power: whole(power, 0, 1000), accuracy: whole(accuracy, 1, 100) },
		...{ special, damages, priority: whole(priority, -10, 10), drain: whole(drain, -100, 100) },
		...isTold(raw(value)),
	};
}
/** Only a GIF or a PNG is shown. */
function isPicture(bytes: Buffer): Buffer {
	const start = bytes.subarray(0, 4).toString("latin1");
	if (bytes.length > MOST_PICTURE || (start !== "GIF8" && start !== "\x89PNG")) throw new Wrong("not a picture");
	return bytes;
}

/** What `response` says, up to `most` bytes: from there, nothing more is taken in. */
async function bodyOf(response: Response, most: number): Promise<Buffer> {
	const parts: Uint8Array[] = [];
	let size = 0;
	const tooBig = () => new Wrong(`more than ${most} bytes`);
	if (Number(response.headers.get("content-length") ?? 0) > most) {
		await response.body?.cancel();
		throw tooBig();
	}
	if (response.body === null) throw new Wrong("empty");
	const reader = response.body.getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return Buffer.concat(parts);
		size += value.length;
		if (size > most) {
			await reader.cancel().catch(() => undefined);
			throw tooBig();
		}
		parts.push(value);
	}
}

/** `list`, shuffled by `random`. */
function shuffled<T>(list: readonly T[], random: () => number): T[] {
	const left = [...list];
	return Array.from({ length: left.length }, () => left.splice(Math.floor(random() * left.length), 1)[0]!);
}

/** Everything it answers with is whole, or it rejects with `Unreachable`, and never with anything else. */
export class Dex {
	readonly #folder: string;
	/** What was asked for, or is being: one request for each. */
	readonly #asked = new Map<string, Promise<unknown>>();
	readonly #pending = new Set<string>();
	#line: Promise<unknown> = Promise.resolve();
	#restUntil = 0;
	#wrong = 0;
	/** Of what is being asked for now. */
	#stop = new AbortController();
	#isClosed = false;
	/** Which are kept whole, once read. */
	#kept: Promise<Set<number>> | undefined;
	#files = 0;

	constructor(folder: string) {
		this.#folder = folder;
	}

	/** Nobody wants what is on its way: it is cut, and what waited for its turn isn't asked for. */
	cancel(): void {
		this.#stop.abort();
		// Whoever wants one of them from now on asks for it anew.
		for (const file of this.#pending) this.#asked.delete(file);
		this.#pending.clear();
		this.#stop = new AbortController();
	}
	/** For good. */
	close(): void {
		this.#isClosed = true;
		this.#stop.abort();
	}

	/** Somebody asks for it themselves: it is tried now, though it was out of reach a moment ago. */
	wake(): void {
		this.#restUntil = 0;
	}

	/** One request after another, with a pause between them, each read to its end before the next. */
	#request<T>(signal: AbortSignal, url: string, most: number, read: (body: Buffer) => T): Promise<T> {
		const check = () => {
			if (signal.aborted || this.#isClosed) throw new Cancelled("nobody wants it");
		};
		let isAsked = false;
		const turn = this.#line.then(async () => {
			check();
			if (Date.now() < this.#restUntil) throw new Unreachable("resting");
			isAsked = true;
			const late = new AbortController();
			const timer = setTimeout(() => late.abort(), ANSWER_MS);
			try {
				const response = await fetch(url, {
					headers: { "User-Agent": AGENT },
					// Neither of them sends anywhere else.
					redirect: "error",
					signal: AbortSignal.any([signal, late.signal, AbortSignal.timeout(PATIENCE_MS)]),
				});
				clearTimeout(timer);
				if (!response.ok) {
					await response.body?.cancel();
					throw new Error(`${response.status}`);
				}
				const answer = read(await bodyOf(response, most));
				this.#wrong = 0;
				return answer;
			} catch (error) {
				check();
				const isWrong = error instanceof Wrong || error instanceof SyntaxError;
				if (!isWrong || ++this.#wrong >= MOST_WRONG) {
					this.#wrong = 0;
					this.#restUntil = Date.now() + REST_MS;
				}
				throw new Unreachable(String(error));
			} finally {
				clearTimeout(timer);
			}
		});
		// Only after somebody was asked for something: out of reach, a draw goes through many at once.
		const pause = () => (isAsked && !signal.aborted ? new Promise((done) => setTimeout(done, GAP_MS)) : undefined);
		this.#line = turn.then(pause, pause);
		return turn;
	}

	/** Whole or not at all, also if Pi stops meanwhile. One that can't be kept is no harm: it is asked for again. */
	async #keep(file: string, body: Buffer | string): Promise<void> {
		const part = join(this.#folder, `${file}.${process.pid}-${this.#files++}.part`);
		try {
			await mkdir(this.#folder, { recursive: true });
			await writeFile(part, body);
			await rename(part, join(this.#folder, file));
		} catch {
			await rm(part, { force: true }).catch(() => undefined);
		}
	}
	/** What is kept in `file`, if `read` takes it; one it doesn't is thrown away. */
	async #read<T>(file: string, read: (body: Buffer) => T): Promise<T | undefined> {
		const path = join(this.#folder, file);
		const body = await readFile(path).catch(() => undefined);
		if (body === undefined) return undefined;
		try {
			return read(body);
		} catch {
			await rm(path, { force: true }).catch(() => undefined);
			return undefined;
		}
	}
	/** What is kept, or else what is answered, which is kept. */
	#once<T>(
		file: string,
		read: (kept: Buffer) => T,
		get: () => Promise<{ value: T; body: Buffer | string }>,
		isAnew = false,
	): Promise<T> {
		const before = this.#asked.get(file) as Promise<T> | undefined;
		if (before !== undefined) return before;
		const now = (async () => {
			const kept = isAnew ? undefined : await this.#read(file, read);
			if (kept !== undefined) return kept;
			const { value, body } = await get();
			await this.#keep(file, body);
			return value;
		})();
		this.#asked.set(file, now);
		this.#pending.add(file);
		const isThis = () => this.#asked.get(file) === now;
		now.then(
			() => isThis() && this.#pending.delete(file),
			() => {
				if (!isThis()) return;
				this.#asked.delete(file);
				this.#pending.delete(file);
			},
		);
		return now;
	}
	/** `isAnew`: what is kept won't do. */
	#data<T>(
		what: string,
		id: string,
		trim: (answer: Raw) => T,
		check: (kept: unknown) => T,
		isAnew = false,
	): Promise<T> {
		// Of when it was asked for: looking in the cache takes a moment.
		const { signal } = this.#stop;
		return this.#once(
			`${what}-${id}.json`,
			(kept) => check(JSON.parse(kept.toString())),
			async () => {
				const value = await this.#request(signal, `${API}/${what}/${id}`, MOST_JSON, (body) =>
					trim(raw(JSON.parse(body.toString()))),
				);
				return { value, body: JSON.stringify(value) };
			},
			isAnew,
		);
	}

	#species = (id: number) => this.#data("pokemon", `${id}`, speciesOf, isSpecies);
	#types = () =>
		Promise.all(Array.from({ length: TYPES }, (_each, at) => this.#data("type", `${at + 1}`, typeOf, isType)));

	#ability = (id: string, isAnew = false) => this.#data("ability", id, namedOf, isNamed, isAnew);
	#move = (id: string, isAnew = false) => this.#data("move", id, attackOf, isAttack, isAnew);

	/**
	 * What the ability of `id` is, or the attack it knows by that name in English: what came with it when it was drawn, so
	 * nothing is asked for but what was kept before descriptions were. `Unreachable`: it can't be had.
	 */
	async about(id: number, attack?: string): Promise<{ name: Words; about: Words }> {
		const species = await this.#species(id);
		if (attack === undefined) {
			if (species.ability === "") return { name: NO_WORDS, about: NO_WORDS };
			const kept = await this.#ability(species.ability);
			const {
				es,
				en,
				about = NO_WORDS,
			} = kept.about !== undefined ? kept : await this.#anew("ability", species.ability, this.#ability);
			return { name: { es, en }, about };
		}
		const move = await this.#called(species, attack);
		if (move === undefined) return { name: NO_WORDS, about: NO_WORDS };
		const kept = await this.#move(move);
		const { name, about = NO_WORDS } = kept.about !== undefined ? kept : await this.#anew("move", move, this.#move);
		return { name, about };
	}
	#anew<T>(what: string, id: string, get: (id: string, isAnew: boolean) => Promise<T>): Promise<T> {
		const file = `${what}-${id}.json`;
		// Whoever is asking for it already, does for all.
		if (!this.#pending.has(file)) this.#asked.delete(file);
		return get(id, true);
	}
	/** Which of its attacks has this name: by how it is spelled, or else among those that are kept. */
	async #called(species: Species, name: string): Promise<string | undefined> {
		const spelt = name
			.toLowerCase()
			.replace(/['’.,]/g, "")
			.replace(/[^a-z0-9]+/g, "-");
		if (species.moves.includes(spelt)) return spelt;
		for (const id of species.moves) {
			const kept = await this.#read(`move-${id}.json`, (body) => isAttack(JSON.parse(body.toString())));
			if (kept?.name.en === name) return id;
		}
		return undefined;
	}

	/** One of its pictures; `undefined`: it has none, or it could not be had. */
	async picture(id: number, kind: PictureKind): Promise<Uint8Array | undefined> {
		if (!Number.isInteger(id) || id < 1 || id > FIRST) return undefined;
		const { signal } = this.#stop;
		try {
			const url = (await this.#species(id)).pictures[kind];
			if (url === undefined) return undefined;
			// By where it is: two kinds may be the same one.
			const file = url.slice(PICTURES.origin.length + PICTURES.folder.length).replace(/[^a-zA-Z0-9]+/g, "-");
			return await this.#once(`${file}.image`, isPicture, async () => {
				const value = await this.#request(signal, url, MOST_PICTURE, isPicture);
				return { value, body: value };
			});
		} catch (error) {
			if (error instanceof Cancelled) throw error;
			return undefined;
		}
	}

	/**
	 * Two at random by `seed`. `Unreachable`: something they need isn't kept and can't be had.
	 * `only`: among these, all of them kept. `wanted`: asked before each step; once it isn't, `Cancelled`.
	 */
	async team(seed: number, only?: readonly number[], wanted = () => true): Promise<Team> {
		const { signal } = this.#stop;
		const check = () => {
			if (signal.aborted || !wanted()) throw new Cancelled("nobody wants it");
		};
		const random = dicer(seed);
		const types = await this.#types();
		const any = () =>
			only === undefined ? 1 + Math.floor(random() * FIRST) : only[Math.floor(random() * only.length)]!;
		const first = any();
		const sum = async (id: number) =>
			Object.values((await this.#species(id)).stats).reduce((total, each) => total + each, 0);
		let second = first;
		for (let tries = 0; tries < 8; tries++) {
			const id = any();
			if (id === first) continue;
			second = id;
			check();
			const both = (await sum(first)) + (await sum(id));
			if (both >= PAIR[0] && both <= PAIR[1]) break;
		}
		if (second === first) second = only === undefined ? (first % FIRST) + 1 : only.find((id) => id !== first)!;
		const creatures: Creature[] = [];
		for (const id of [first, second]) creatures.push(await this.#creature(id, types, random, check));
		return {
			creatures,
			types: Object.fromEntries(types.map(({ id, name }) => [id, name])),
			chart: Object.fromEntries(
				types.map(({ id, double, half, none }) => [
					id,
					Object.fromEntries([
						...double.map((each) => [each, 2] as const),
						...half.map((each) => [each, 0.5] as const),
						...none.map((each) => [each, 0] as const),
					]),
				]),
			),
		};
	}

	/** Which are kept whole, to play with no internet. */
	async kept(): Promise<number[]> {
		return [...(await this.#whole())];
	}
	#whole(): Promise<Set<number>> {
		this.#kept ??= this.#read(
			WHOLE,
			(body) => new Set(list(JSON.parse(body.toString()), FIRST).map((each) => whole(each, 1, FIRST))),
		).then((kept) => kept ?? new Set());
		return this.#kept;
	}
	async #isWhole(id: number): Promise<void> {
		const all = await this.#whole();
		if (all.has(id)) return;
		all.add(id);
		await this.#keep(WHOLE, JSON.stringify([...all]));
	}

	async #creature(id: number, types: readonly Type[], random: () => number, check: () => void): Promise<Creature> {
		check();
		const species = await this.#species(id);
		if (!species.types.every((type) => types.some((each) => each.id === type)))
			throw new Unreachable("a type unknown");
		const name = await this.#data("pokemon-species", `${id}`, wordsOf, isWords);
		const { es, en } = species.ability === "" ? NO_WORDS : await this.#ability(species.ability);
		const moves = await this.#moves(species, types, random, check);
		let isWhole = moves.length > 0;
		for (const kind of PICTURE_KINDS) {
			check();
			isWhole = (await this.picture(id, kind)) !== undefined && isWhole;
		}
		if (isWhole) await this.#isWhole(id);
		return {
			id: `${id}`,
			name,
			types: species.types,
			stats: species.stats,
			moves,
			ability: { es, en },
			art: `${id}`,
		};
	}

	/**
	 * Four of the attacks it can learn: two of its own type (one of each, if it has two), and the rest of others, all
	 * apart. Which type an attack is of comes with the types, so only those that may be chosen are asked for.
	 */
	async #moves(species: Species, types: readonly Type[], random: () => number, check: () => void): Promise<Move[]> {
		const known = new Set(species.moves);
		const left = new Map(
			types.map(
				({ id, moves }) =>
					[
						id,
						shuffled(
							moves.filter((each) => known.has(each)),
							random,
						),
					] as const,
			),
		);
		const chosen: Attack[] = [];
		const weak: Attack[] = [];
		const take = async (type: string): Promise<boolean> => {
			const from = left.get(type) ?? [];
			for (let id = from.pop(); id !== undefined; id = from.pop()) {
				// One that can't be had is left out: another that is kept will do.
				check();
				const attack = await this.#move(id).catch((error: unknown) => {
					if (error instanceof Cancelled) throw error;
					return undefined;
				});
				if (attack?.damages !== true) continue;
				if (attack.power < LEAST_POWER) {
					weak.push(attack);
					continue;
				}
				chosen.push(attack);
				return true;
			}
			return false;
		};
		const own = species.types;
		for (const type of [own[0]!, own.at(-1)!]) await take(type);
		const others = shuffled(
			types.map(({ id }) => id).filter((id) => !own.includes(id)),
			random,
		);
		for (const type of others) if (chosen.length < MOVES) await take(type);
		// One that knows few: more of the same types.
		for (const type of [...own, ...others]) while (chosen.length < MOVES && (await take(type)));
		return [...chosen, ...weak].slice(0, MOVES).map(({ damages: _damages, about: _about, ...move }) => move);
	}
}
