// The phrases of `phrases.txt`, and what a cleanup took from one that it shouldn't have.
import { readFileSync } from "node:fs";
import { bare, isWord, tokensOf } from "../words.ts";

export type Phrase = { readonly said: string; readonly loose: readonly boolean[] };

/** Each phrase as it is said, and which of its words may go: those between braces. */
export const parse = (file: string): readonly Phrase[] =>
	readFileSync(new URL(file, import.meta.url), "utf8")
		.split("\n")
		.filter((line) => line !== "" && !line.startsWith("#"))
		.map((line) => {
			const loose: boolean[] = [];
			for (const [i, part] of line.split(/[{}]/).entries())
				for (const { text } of tokensOf(part)) if (isWord(text)) loose.push(i % 2 === 1);
			return { said: line.replace(/[{}]/g, ""), loose };
		});
export const PHRASES = parse("phrases.txt");

const wordsOf = (text: string) => tokensOf(text).flatMap(({ text: word }) => (isWord(word) ? [bare(word)] : []));

/** Whether `text` is `phrase` with nothing missing but what may go, nothing added and nothing moved. */
export function meansTheSame({ said, loose }: Phrase, text: string): boolean {
	const all = wordsOf(said);
	const left = wordsOf(text);
	// Any of two equal words may be the one that went.
	const fits = (at: number, from: number): boolean => {
		if (at === all.length) return from === left.length;
		if (all[at] === left[from] && fits(at + 1, from + 1)) return true;
		return loose[at] === true && fits(at + 1, from);
	};
	return fits(0, 0);
}
