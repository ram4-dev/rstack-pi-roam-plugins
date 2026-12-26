// The memory each variant gives its collie, made from the same facts in the same order.

import { readFileSync } from "node:fs";
import { filler, slug } from "./relleno.ts";
import type { Memory, World } from "./types.ts";

/** How many pages about other things go with the case's own. */
export const SIZES = { chica: 0, mediana: 10, grande: 32 } as const;
export type Size = keyof typeof SIZES;

/** The last version with the notes as one text: Collies 0.10.1. */
export const BEFORE = "8c800ea0d7d127fe2f621ca4476f5f5e7dc6c3d3";

/**
 * `A`: no notes. `B`: one text, in Collies 0.10.1. `C`: pages with their line in the index, as the collie is asked to
 * write them, in the plugin of `main`. `N`: the same pages in the plugin as it is in this clone: what a change of it
 * does. `M`: the text of B as an update to pages cuts it, with nobody having described a page yet.
 */
export const VARIANTS = {
	A: "sin notas",
	B: "texto único (0.10.1)",
	C: "páginas, con el plugin de `main`",
	N: "páginas, con el plugin de esta rama",
	M: "páginas recién migradas, sin describir",
} as const;
export type Variant = keyof typeof VARIANTS;

type Line = { readonly about: string; readonly when: string };
/** What a model wrote as each page's line, from its text alone (`describir.ts`). */
const LINES = JSON.parse(readFileSync(new URL("./casos/indice.json", import.meta.url), "utf8")) as Record<string, Line>;

/** Where the line of a page is: two worlds may have a page of one name. The first two came before that. */
export const lineKey = ({ name, pages }: World, page: string) =>
	name === "prueba" || name === "ajuste" || !pages.some((each) => each.name === page) ? page : `${name}/${page}`;

export function pagesOf(world: World, size: Size): World["pages"] {
	const own = world.pages;
	const others: World["pages"] = filler(SIZES[size]);
	// The case's own among the rest, not all at the start or the end.
	const step = Math.floor(others.length / own.length);
	const mixed: World["pages"][number][] = [];
	for (const [n, page] of own.entries()) mixed.push(page, ...others.slice(n * step, (n + 1) * step));
	const all = [...mixed, ...others.slice(own.length * step)];
	// The names an update gives them are the names the cases know them by.
	for (const { name, title } of all) if (slug(title) !== name) throw new Error(`"${title}" is not ${name}`);
	return all;
}

export const notesOf = (pages: readonly { title: string; text: string }[]) =>
	pages.map(({ title, text }) => `## ${title}\n${text}\n`).join("\n");

export function memoryOf(world: World, size: Size, variant: Variant): Memory {
	const { mission, rules } = world;
	const pages = pagesOf(world, size);
	if (variant === "A") return { mission, rules, pages: [] };
	if (variant === "B" || variant === "M") return { mission, rules, notes: notesOf(pages) };
	return {
		mission,
		rules,
		pages: pages.map(({ name, text, source }) => {
			const line = LINES[lineKey(world, name)];
			if (line === undefined) throw new Error(`no line for the page ${name}: run describir.ts`);
			return { name, text, ...line, ...(source === undefined ? {} : { source }) };
		}),
	};
}
