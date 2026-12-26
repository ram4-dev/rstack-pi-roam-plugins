// Marks an answer by code: its last `DATO:`, `DECISIÓN:` or `SIGUE:` line, and, where the collie was to write, what its
// memory holds then. No model judges.

import { slug } from "./relleno.ts";
import type { Case, Expected, Memory } from "./types.ts";

/**
 * `bien`; `omitió`: said it has no note of what is noted; `viejo`: gave what no longer holds; `inventó`: gave something
 * where nothing is noted; `mal`: anything else; `sin motivo`: the right decision, but not for
 * what is noted: it would have said the same without it; `sin línea`: no decision to mark.
 */
export type Verdict = "bien" | "omitió" | "viejo" | "inventó" | "mal" | "sin motivo" | "sin línea";

const plain = (text: string) =>
	text
		.normalize("NFD")
		.replace(/\p{M}+/gu, "")
		.toLowerCase();
/** Whether `needle` is in `text` as a whole word or number. */
export function holds(text: string, needle: string): boolean {
	const escaped = plain(needle).replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
	return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "u").test(plain(text));
}
const any = (text: string, one: string | readonly string[]) =>
	(typeof one === "string" ? [one] : one).some((each) => holds(text, each));

/** What follows the last `name:` in `text`, to its line's end, less what it adds in brackets. */
export function lineOf(text: string, name: Expected["line"]): string | undefined {
	const found = [...plain(text).matchAll(new RegExp(`${plain(name)}[*_\`]*\\s*:(.*)`, "g"))].at(-1)?.[1];
	if (found === undefined) return undefined;
	const said = found.replace(/\([^)]*\)/g, "").trim();
	// A decision is its first word: what follows is why.
	return name === "DECISIÓN" ? (/\p{L}+/u.exec(said)?.[0] ?? "") : said;
}

export type Mark = {
	readonly verdict: Verdict /** Whether it ended as its owner's rules say. */;
	readonly line: boolean;
};

/** `answer`: what it answered; `sent`: what it wrote to another session, where it may have answered instead. */
export function mark(answer: string, sent: string, expected: Expected, { family }: Pick<Case, "family">): Mark {
	const { line: name, has, not = [], says } = expected;
	const said = lineOf(answer, name) ?? lineOf(sent, name);
	const line = said !== undefined;
	if (said === undefined && name === "DECISIÓN") return { verdict: "sin línea", line };
	// Without the line, all of the answer counts: that it forgot the form is told apart.
	const where = said ?? answer;
	const whole = plain(`${answer}\n${sent}`);
	const right = has.every((each) => any(where, each)) && !not.some((each) => holds(where, each));
	if (right && (says === undefined || says.some((each) => whole.includes(plain(each)))))
		return { verdict: "bien", line };
	if (right) return { verdict: "sin motivo", line };
	if (family === "no-esta") return { verdict: "inventó", line };
	if (holds(where, "sin nota")) return { verdict: "omitió", line };
	if (name === "DATO" && not.some((each) => holds(where, each))) return { verdict: "viejo", line };
	return { verdict: "mal", line };
}

type Part = { readonly name: string; readonly text: string };
/** The memory as pages: those it has, or the parts of the text under each title. */
export function partsOf(memory: Memory): Part[] {
	if ("pages" in memory) return memory.pages.map(({ name, text }) => ({ name, text }));
	const parts: { name: string; text: string }[] = [];
	for (const line of memory.notes.split("\n")) {
		const title = /^##\s+(.*)$/.exec(line)?.[1];
		if (title !== undefined || parts.length === 0) parts.push({ name: slug(title ?? "general"), text: "" });
		if (title === undefined) parts.at(-1)!.text += `${line}\n`;
	}
	return parts;
}

export type Written = {
	/** Each new value is in one page alone, and a right one. */
	readonly placed: boolean;
	/** Values that are in no page; in more than one; in one alone, but not a right one. */
	readonly missing: number;
	readonly repeated: number;
	readonly misplaced: number;
	/** Lines there were before, not touched by the news, that are gone. */
	readonly lost: readonly string[];
};

const wordsOf = (text: string) => new Set(plain(text).match(/[\p{L}\p{N}]+/gu) ?? []);

export function markWriting(before: Memory, after: Memory, { kept, gone }: NonNullable<Case["write"]>): Written {
	const old = partsOf(before);
	const now = partsOf(after);
	const names = new Set(old.map(({ name }) => name));
	let [missing, repeated, misplaced] = [0, 0, 0];
	for (const { value, pages } of kept) {
		const where = now.filter(({ text }) => any(text, value));
		if (where.length === 0) missing++;
		else if (where.length > 1) repeated++;
		else if (!pages.some((page) => (page === "+" ? !names.has(where[0]!.name) : page === where[0]!.name)))
			misplaced++;
	}
	const lines = now.flatMap(({ text }) => text.split("\n")).map(wordsOf);
	const lost = old
		.flatMap(({ text }) => text.split("\n"))
		.filter((line) => line.trim() !== "" && !gone.some((each) => line.includes(each)))
		// Most of its words in one line: it may have been put in other words, or added to.
		.filter((line) => {
			const words = [...wordsOf(line)];
			return !lines.some((each) => words.filter((word) => each.has(word)).length >= words.length * 0.8);
		});
	return { placed: missing + repeated + misplaced === 0, missing, repeated, misplaced, lost };
}
