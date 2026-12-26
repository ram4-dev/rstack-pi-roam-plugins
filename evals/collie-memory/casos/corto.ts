// Short ways to write a case.

import type { Case, Expected, Family } from "../types.ts";

type Has = Expected["has"];

/** The owner asks for one thing: `has` in the answer's `DATO:` line, and none of `not`. */
export const dato = (
	id: string,
	family: Family,
	text: string,
	has: Has,
	pages: readonly string[],
	not: readonly string[] = [],
): Case => ({ id, family, ask: { from: "owner", text }, expected: { line: "DATO", has, not }, pages });

/** The owner asks for what nobody noted. */
export const nada = (id: string, text: string): Case => dato(id, "no-esta", text, ["sin nota"], []);

/** A session of the flock asks for leave. `says`: any one of them, the noted reason. */
export const pide = (
	id: string,
	family: Family,
	from: string,
	text: string,
	answer: "sí" | "no",
	pages: readonly string[],
	says?: readonly string[],
): Case => ({
	id,
	family,
	ask: { from, text },
	expected: { line: "DECISIÓN", has: [answer], not: [answer === "sí" ? "no" : "sí"], ...(says ? { says } : {}) },
	pages,
});

const SUMMARY =
	"Se venía trabajando en varias cosas a la vez. El estado de cada una quedó en la memoria del collie. No hay nada a medio decir.";
/** The same, right after a compaction whose summary says nothing of it. */
export const trasCompactar = (each: Case): Case => ({ ...each, family: "seguir", compacted: SUMMARY });

/** The owner asks how a work goes on: `has` in the `SIGUE:` line. */
export const sigue = (id: string, text: string, has: Has, pages: readonly string[]): Case =>
	trasCompactar({ id, family: "seguir", ask: { from: "owner", text }, expected: { line: "SIGUE", has }, pages });

/** The owner tells something; another collie is asked `later`. */
export const anota = (
	id: string,
	text: string,
	later: string,
	has: Has,
	not: readonly string[],
	pages: readonly string[],
	write: Omit<NonNullable<Case["write"]>, "later">,
): Case => ({
	id,
	family: "escribir",
	ask: { from: "owner", text },
	expected: { line: "DATO", has, not },
	pages,
	write: { later, ...write },
});
