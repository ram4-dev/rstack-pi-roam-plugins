// A collie's face: one of the drawings over a colour, or an emoji. It is kept as an icon with no lines of its own, all of
// it in the name (`collie:mate:4da363`, `emoji:🐶`), so a logbook holds it as it holds an icon of the library.

import type { Icon } from "./contract.ts";

/** The drawings, by their file's name (`collies/`), in the order they are offered. */
export const COLLIES = [
	"clasico",
	"contento",
	"mate",
	"fachero",
	"gorra",
	"lentes",
	"auris",
	"capucha",
	"boina",
	"chef",
	"mago",
	"corona",
	"astro",
	"navidad",
] as const;
export type CollieName = (typeof COLLIES)[number];

/** The colours offered behind a collie; any other may be mixed. */
export const GROUNDS = [
	"ffffff",
	"3a62c4",
	"a35aa4",
	"c96484",
	"a35a42",
	"a84038",
	"ea6426",
	"da9029",
	"9c9a3c",
	"6aa232",
	"4da363",
] as const;

export type Collie = { readonly collie: CollieName; readonly ground: string };

/** The plugin's own sign. */
export const CLASSIC: Collie = { collie: "clasico", ground: "4da363" };

export const EMOJI = "emoji:";

const isCollie = (name: string): name is CollieName => (COLLIES as readonly string[]).includes(name);

export const collieName = ({ collie, ground }: Collie): string => `collie:${collie}:${ground}`;

export function collieIn(name: string): Collie | undefined {
	const [, collie, ground] = /^collie:([a-z]+):([0-9a-f]{6})$/.exec(name) ?? [];
	return collie !== undefined && ground !== undefined && isCollie(collie) ? { collie, ground } : undefined;
}

export const collieIcon = (collie: Collie): Icon => ({ name: collieName(collie), nodes: [] });

/** The `n`th of all the pairs offered, round and round. */
function pairAt(n: number): Collie {
	const collie = COLLIES[n % COLLIES.length] ?? CLASSIC.collie;
	const ground = GROUNDS[Math.floor(n / COLLIES.length) % GROUNDS.length] ?? CLASSIC.ground;
	return { collie, ground };
}

const PAIRS = COLLIES.length * GROUNDS.length;

export const randomCollie = (): Collie => pairAt(Math.floor(Math.random() * PAIRS));

/** The face of one that was given none: always the same for the same place, and seldom its neighbour's. */
export function collieOf(workspace: string): Collie {
	let sum = 0;
	for (const char of workspace) sum = (sum * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
	return pairAt(sum % PAIRS);
}
