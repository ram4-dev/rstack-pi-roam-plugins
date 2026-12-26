// The creatures of PokéAPI, for who turns them on: asked for by Pi's server while somebody plays, one request at a time
// and each only once, and kept in Pi's cache folder, never here. https://pokeapi.co/docs/v2#fairuse
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type Chart, type Creature, dicer, type Move, type Stats, type Words } from "./engine.ts";

const API = "https://pokeapi.co/api/v2";
const PICTURES = "https://raw.githubusercontent.com/PokeAPI/sprites/";
const AGENT = "pi-battle (https://github.com/ram4-dev/rstack-pi-roam-plugins)";
const FIRST = 151;
const TYPES = 18;
const GAP_MS = 100;
const PATIENCE_MS = 10_000;
/** After it could not be reached, how long it isn't asked again. */
const REST_MS = 60_000;
const MOST_PICTURE = 500_000;
/** Those that cost what this game doesn't charge for (falling with it, a turn to rest) are left out by their power. */
const MOST_POWER = 120;
/** Under it, only for who knows nothing better. */
const LEAST_POWER = 40;
const MOVES = 4;
/** Two of them, together: neither a pair that can't win nor one that can't lose. The sum of their six stats. */
const PAIR = [700, 1040] as const;

export const PICTURE_KINDS = ["front", "back", "front-still", "back-still"] as const;
export type PictureKind = (typeof PICTURE_KINDS)[number];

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
type Attack = Move & { damages: boolean };
type Named = { readonly name: string };
type Raw = Record<string, unknown>;

export class Unreachable extends Error {}

const named = (value: unknown): string => (value as Named).name;
const all = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : []);
/** `fetch-me` as "Fetch Me", where it has no name in words. */
const spelled = (id: string) =>
	id.replace(/(^|-)(\w)/g, (_all, dash: string, letter: string) => (dash && " ") + letter.toUpperCase());
function wordsOf(raw: Raw, id: string): Words {
	const inLanguage = (...languages: string[]) => {
		for (const language of languages)
			for (const each of all(raw.names)) if (named(each.language) === language) return String(each.name);
		return undefined;
	};
	const en = inLanguage("en") ?? spelled(id);
	return { es: inLanguage("es", "es-419") ?? en, en };
}
const STAT_NAMES: Readonly<Record<string, keyof Stats>> = {
	...{ hp: "hp", attack: "atk", defense: "def", speed: "spe" },
	...{ "special-attack": "spa", "special-defense": "spd" },
};
/** The parts an answer may lack. */
const under = (value: unknown, ...path: string[]): unknown =>
	path.reduce<unknown>((at, key) => (typeof at === "object" && at !== null ? (at as Raw)[key] : undefined), value);

function speciesOf(raw: Raw): Species {
	const stats: Stats = { hp: 50, atk: 50, def: 50, spa: 50, spd: 50, spe: 50 };
	for (const each of all(raw.stats)) {
		const name = STAT_NAMES[named(each.stat)];
		if (name !== undefined) stats[name] = Number(each.base_stat);
	}
	const still = raw.sprites;
	const moving = under(still, "versions", "generation-v", "black-white", "animated");
	const pictures: Species["pictures"] = {};
	const add = (kind: PictureKind, ...urls: unknown[]) => {
		const url = urls.find((each) => typeof each === "string" && each.startsWith(PICTURES));
		if (url !== undefined) pictures[kind] = url as string;
	};
	add("front", under(moving, "front_default"), under(still, "front_default"));
	add("back", under(moving, "back_default"), under(still, "back_default"), under(still, "front_default"));
	add("front-still", under(still, "front_default"));
	add("back-still", under(still, "back_default"), under(still, "front_default"));
	const abilities = all(raw.abilities);
	const ability = abilities.find((each) => each.is_hidden !== true) ?? abilities[0];
	return {
		...{ name: String(raw.name), types: all(raw.types).map((each) => named(each.type)), stats, pictures },
		ability: ability === undefined ? "" : named(ability.ability),
		moves: all(raw.moves).map((each) => named(each.move)),
	};
}
function typeOf(raw: Raw): Type {
	const id = String(raw.name);
	const to = (key: string) => all(under(raw.damage_relations, key)).map(named);
	return {
		...{ id, name: wordsOf(raw, id), moves: all(raw.moves).map(named) },
		...{ double: to("double_damage_to"), half: to("half_damage_to"), none: to("no_damage_to") },
	};
}
function attackOf(raw: Raw): Attack {
	const power = Number(raw.power ?? 0);
	return {
		...{ name: wordsOf(raw, String(raw.name)), type: named(raw.type), power },
		// None told: it never misses.
		...{ accuracy: Number(raw.accuracy ?? 100), special: named(raw.damage_class) === "special" },
		...{ priority: Number(raw.priority ?? 0), drain: Number(under(raw, "meta", "drain") ?? 0) },
		damages: power > 0 && power <= MOST_POWER,
	};
}

/** `list`, shuffled by `random`. */
function shuffled<T>(list: readonly T[], random: () => number): T[] {
	const left = [...list];
	return Array.from({ length: left.length }, () => left.splice(Math.floor(random() * left.length), 1)[0]!);
}

export class Dex {
	readonly #folder: string;
	/** What was asked for, or is being: one request for each. */
	readonly #asked = new Map<string, Promise<unknown>>();
	#line: Promise<unknown> = Promise.resolve();
	#restUntil = 0;

	constructor(folder: string) {
		this.#folder = folder;
	}

	/** One request after another, with a pause between them. */
	#request(url: string): Promise<Response> {
		const turn = this.#line.then(async () => {
			if (Date.now() < this.#restUntil) throw new Unreachable();
			try {
				const response = await fetch(url, {
					headers: { "User-Agent": AGENT },
					signal: AbortSignal.timeout(PATIENCE_MS),
				});
				if (!response.ok) throw new Error(`${response.status}`);
				return response;
			} catch (error) {
				this.#restUntil = Date.now() + REST_MS;
				throw new Unreachable(String(error));
			} finally {
				await new Promise((done) => setTimeout(done, GAP_MS));
			}
		});
		this.#line = turn.catch(() => undefined);
		return turn;
	}

	/** What is kept under `file`, or else what `get` answers, which is kept. */
	#once<T>(file: string, read: (kept: Buffer) => T, get: () => Promise<Buffer>): Promise<T> {
		const before = this.#asked.get(file) as Promise<T> | undefined;
		if (before !== undefined) return before;
		const path = join(this.#folder, file);
		const now = (async () => {
			const kept = await readFile(path).catch(() => undefined);
			if (kept !== undefined) return read(kept);
			const got = await get();
			await mkdir(this.#folder, { recursive: true });
			// Whole or not at all, also if Pi stops meanwhile.
			await writeFile(`${path}.part`, got);
			await rename(`${path}.part`, path);
			return read(got);
		})();
		this.#asked.set(file, now);
		now.catch(() => this.#asked.delete(file));
		return now;
	}
	#data<T>(what: string, id: string, trim: (raw: Raw) => T): Promise<T> {
		// It names a file, and comes from an answer.
		if (!/^[a-z0-9-]+$/.test(id)) return Promise.reject(new Unreachable(`${what}: a bad name`));
		return this.#once(
			`${what}-${id}.json`,
			(kept) => JSON.parse(kept.toString()) as T,
			async () => {
				const answer = await this.#request(`${API}/${what}/${id}`);
				return Buffer.from(JSON.stringify(trim((await answer.json()) as Raw)));
			},
		);
	}

	#species = (id: number) => this.#data("pokemon", `${id}`, speciesOf);
	#types = () => Promise.all(Array.from({ length: TYPES }, (_each, at) => this.#data("type", `${at + 1}`, typeOf)));

	/** One of its pictures; `undefined`: it has none, or it could not be had. */
	async picture(id: number, kind: PictureKind): Promise<Uint8Array | undefined> {
		if (!Number.isInteger(id) || id < 1 || id > FIRST) return undefined;
		try {
			const url = (await this.#species(id)).pictures[kind];
			if (url === undefined) return undefined;
			return await this.#once(
				// By where it is: two kinds may be the same one.
				`${url.slice(PICTURES.length).replace(/[^a-zA-Z0-9]+/g, "-")}.image`,
				(kept) => kept,
				async () => {
					const bytes = Buffer.from(await (await this.#request(url)).arrayBuffer());
					if (bytes.length > MOST_PICTURE) throw new Unreachable("too big");
					return bytes;
				},
			);
		} catch (error) {
			if (error instanceof Unreachable) return undefined;
			throw error;
		}
	}

	/**
	 * Two at random by `seed`. `Unreachable`: something they need isn't kept and can't be had.
	 * `only`: among these, all of them kept.
	 */
	async team(seed: number, only?: readonly number[]): Promise<Team> {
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
			const both = (await sum(first)) + (await sum(id));
			if (both >= PAIR[0] && both <= PAIR[1]) break;
		}
		if (second === first) second = only === undefined ? (first % FIRST) + 1 : only.find((id) => id !== first)!;
		const creatures: Creature[] = [];
		for (const id of [first, second]) creatures.push(await this.#creature(id, types, random));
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
		const file = join(this.#folder, "whole.json");
		return readFile(file, "utf8").then(
			(text) => JSON.parse(text) as number[],
			() => [],
		);
	}
	async #isWhole(id: number): Promise<void> {
		const before = await this.kept();
		if (!before.includes(id)) await writeFile(join(this.#folder, "whole.json"), JSON.stringify([...before, id]));
	}

	async #creature(id: number, types: readonly Type[], random: () => number): Promise<Creature> {
		const species = await this.#species(id);
		const name = await this.#data("pokemon-species", `${id}`, (raw) => wordsOf(raw, String(raw.name)));
		const ability =
			species.ability === ""
				? { es: "", en: "" }
				: await this.#data("ability", species.ability, (raw) => wordsOf(raw, String(raw.name)));
		const moves = await this.#moves(species, types, random);
		for (const kind of PICTURE_KINDS) await this.picture(id, kind);
		if (Date.now() >= this.#restUntil) await this.#isWhole(id);
		return { id: `${id}`, name, types: species.types, stats: species.stats, moves, ability, art: `${id}` };
	}

	/**
	 * Four of the attacks it can learn: two of its own type (one of each, if it has two), and the rest of others, all
	 * apart. Which type an attack is of comes with the types, so only those that may be chosen are asked for.
	 */
	async #moves(species: Species, types: readonly Type[], random: () => number): Promise<Move[]> {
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
				const attack = await this.#data("move", id, attackOf).catch(() => undefined);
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
		return [...chosen, ...weak].slice(0, MOVES).map(({ damages: _damages, ...move }) => move);
	}
}
