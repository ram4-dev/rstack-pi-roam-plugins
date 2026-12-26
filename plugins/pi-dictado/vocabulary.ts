// The person's own words: how each is written, and what the speech model writes when it hears it. Applied before the
// cleanup, which would take "pi ar" for a slip and delete it.
import { bare } from "./words.ts";

export type Term = { readonly write: string; readonly heard: readonly string[] };

/** What a speech model makes of words any team says. */
export const COMMON_TERMS: readonly Term[] = [
	{ write: "PR", heard: ["pi ar", "pi erre"] },
	{ write: "issue", heard: ["isu", "ishu", "issu"] },
	{ write: "worktree", heard: ["world tree", "work tree"] },
	{ write: "GitHub", heard: ["git hub", "guithub"] },
];

const WORD = /[\p{L}\p{N}_]+/gu;
/** Between two words of one term: "pi ar", "pi-ar". A comma or a full stop is the person's, and ends it. */
const BETWEEN = /^[ \t\u00a0-]+$/u;

type Spelling = { readonly words: readonly string[]; readonly write: string };

/** `text` with each term written as the person wants it: the longest that fits wins, and nothing inside a word changes. */
export function withTerms(text: string, terms: readonly Term[]): string {
	const spellings = terms
		.flatMap(({ write, heard }) => [write, ...heard].map((said) => ({ words: wordsOf(said), write: write.trim() })))
		.filter(({ words, write }) => words.length > 0 && write !== "")
		.sort((a, b) => b.words.length - a.words.length);
	if (spellings.length === 0) return text;
	const byFirst = new Map<string, Spelling[]>();
	for (const spelling of spellings) {
		const first = spelling.words[0]!;
		byFirst.set(first, [...(byFirst.get(first) ?? []), spelling]);
	}
	const words = Array.from(text.matchAll(WORD), ({ 0: word, index }) => ({
		word,
		start: index,
		end: index + word.length,
	}));
	let written = "";
	let from = 0;
	for (let at = 0; at < words.length; at++) {
		const { start } = words[at]!;
		const found = byFirst.get(bare(words[at]!.word))?.find(({ words: said }) =>
			said.every((word, i) => {
				const here = words[at + i];
				if (here === undefined || bare(here.word) !== word) return false;
				return i === 0 || BETWEEN.test(text.slice(words[at + i - 1]!.end, here.start));
			}),
		);
		if (found === undefined) continue;
		const last = words[at + found.words.length - 1]!;
		if (!stands(text, start, last.end)) continue;
		written += text.slice(from, start) + found.write;
		from = last.end;
		at += found.words.length - 1;
	}
	return written + text.slice(from);
}

const wordsOf = (said: string): string[] => Array.from(said.matchAll(WORD), ([word]) => bare(word));

/** Whether what is there is said on its own: no part of a path, an address, a flag or a file's name. */
function stands(text: string, start: number, end: number): boolean {
	return (
		!/[/\\@#_=.:-]$/u.test(text.slice(0, start).replace(/[.:]\s+$/u, "")) &&
		!/^(?:[/\\@_=-]|[.:]\S)/u.test(text.slice(end))
	);
}
