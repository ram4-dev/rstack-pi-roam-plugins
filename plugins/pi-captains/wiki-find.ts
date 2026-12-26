// Looking for words in the text of all the pages, line by line: for the captain's `find_text`, and to tell it, as it
// writes a page, where else the same is said. No I/O.

import { FOUND_MAX, type FoundLine, type StoredPage, type TextFound } from "./wiki-contract.ts";

const LINE_MAX = 240;
/** Lines told of beside a page that was just written. */
const ALSO_MAX = 6;

/** Words that say nothing of what a line is about, in the languages collies write in. */
const EMPTY = new Set(
	(
		"que los las del con por para una uno unos unas como mas pero sin sus este esta esto ese esa eso son fue ser hay cada " +
		"entre desde hasta donde cuando cual quien nos les muy tambien solo todo toda todos todas otro otra ahora antes " +
		"the and for with from that this these those are was were has have its not but you your our their when where which " +
		"what who how each only also all any now before after"
	).split(" "),
);

const fold = (text: string) =>
	text
		.normalize("NFD")
		.replace(/\p{M}+/gu, "")
		.toLowerCase();

/** The words of `text` that count, each as the start it shares with its other forms; numbers and codes as they are. */
function stems(text: string): string[] {
	const words = fold(text).match(/[\p{L}\p{N}]+(?:[.,:/_-][\p{L}\p{N}]+)*/gu) ?? [];
	return [...new Set(words.filter((word) => /\p{N}/u.test(word) || (word.length > 2 && !EMPTY.has(word))).map(stem))];
}
const stem = (word: string) =>
	/\p{N}/u.test(word) || word.length < 5 ? word : word.slice(0, Math.max(4, word.length - 2));

/** Two forms of a word: `afiche` and `afiches` are cut to different lengths. */
const isSame = (a: string, b: string) =>
	a === b || (a.length > 3 && b.length > 3 && !/\p{N}/u.test(a + b) && (a.startsWith(b) || b.startsWith(a)));

/** Whether a word of `text`, already folded, starts with `wanted`; a number has to be the whole of it. */
function has(text: string, wanted: string): boolean {
	const isWhole = /\p{N}/u.test(wanted) || wanted.length < 4;
	for (let at = text.indexOf(wanted); at !== -1; at = text.indexOf(wanted, at + 1)) {
		const isStart = at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]!);
		if (isStart && !(isWhole && /[\p{L}\p{N}]/u.test(text[at + wanted.length] ?? " "))) return true;
	}
	return false;
}

type Line = { readonly page: StoredPage; readonly line: number; readonly text: string };

const linesOf = (page: StoredPage): Line[] =>
	page.text.split("\n").flatMap((text, at) => (text.trim() === "" ? [] : [{ page, line: at + 1, text }]));

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

function shown({ page, line, text }: Line): FoundLine {
	const said = text.trim();
	return {
		page: page.name,
		line,
		text: said.length > LINE_MAX ? `${said.slice(0, LINE_MAX)}…` : said,
		...(page.at === 0 ? {} : { changed: dayOf(page.at) }),
		...(page.sources.length === 0 ? {} : { sources: [...page.sources] }),
	};
}

/**
 * The lines that say `text`: those with it as it was typed; else those with the most of its words, at least half, the
 * page's name counting as part of each of its lines. Case, accents and a word's ending don't matter.
 */
export function findText(pages: readonly StoredPage[], text: string): TextFound {
	const typed = fold(text).trim();
	const words = stems(text);
	const ranked = pages.flatMap(linesOf).flatMap((each) => {
		const said = fold(each.text);
		if (typed !== "" && has(said, typed)) return [{ each, score: words.length + 1 }];
		const named = `${fold(each.page.name.replaceAll("-", " "))} ${said}`;
		const here = words.filter((word) => has(said, word)).length;
		const score = words.filter((word) => has(named, word)).length;
		return here > 0 && score * 2 >= words.length ? [{ each, score }] : [];
	});
	const best = Math.max(0, ...ranked.map(({ score }) => score));
	// Where some line has all or nearly all of it, those with half are noise. Of two words one is half: it counts only
	// beside a line with both, which it may correct.
	const nearly = words.length > 2 ? best - 1 : best;
	const beside = new Set(ranked.filter(({ score }) => score === best).map(({ each }) => each.page));
	const good = ranked
		.filter(({ each, score }) => score >= nearly || (score >= best - 1 && beside.has(each.page)))
		.sort((a, b) => b.score - a.score);
	return {
		text,
		lines: good.slice(0, FOUND_MAX).map(({ each }) => shown(each)),
		more: Math.max(0, good.length - FOUND_MAX),
	};
}

/**
 * The lines of other pages about what was just changed in one: what they say may no longer hold. Taken from the words
 * of the lines that were taken out or put in; a line that has all the new numbers is up to date.
 */
export function alsoSaid(
	pages: readonly StoredPage[],
	before: Pick<StoredPage, "text"> | undefined,
	after: StoredPage,
): FoundLine[] {
	const [was, is] = [before?.text.split("\n") ?? [], after.text.split("\n")];
	const put = is.filter((line) => !was.includes(line));
	const out = was.filter((line) => !is.includes(line));
	if (put.length === 0) return [];
	const numbers = stems(put.join("\n")).filter(
		(word) => /\p{N}/u.test(word) && !out.some((line) => has(fold(line), word)),
	);
	// Line by line: a long new page is about many things, and shares a word or two with every other.
	const changes = [...put, ...out].map(stems).filter(({ length }) => length > 1);
	// Words the page says no more: another line about the change has some, where one alike about something else doesn't.
	const now = stems(after.text);
	const gone = stems(out.join("\n")).filter((word) => !now.some((other) => isSame(word, other)));
	const found = pages
		.filter(({ key }) => key !== after.key)
		.flatMap(linesOf)
		.flatMap((each) => {
			const words = stems(each.text);
			const said = fold(each.text);
			if (numbers.length > 0 && numbers.every((word) => has(said, word))) return [];
			if (gone.length > 0 && !words.some((word) => gone.some((other) => isSame(word, other)))) return [];
			const score = Math.max(
				0,
				...changes.map((change) => words.filter((word) => change.some((other) => isSame(word, other))).length),
			);
			return score > 2 || (score === 2 && words.length <= 4) ? [{ each, score }] : [];
		})
		.sort((a, b) => b.score - a.score);
	return found.slice(0, ALSO_MAX).map(({ each }) => shown(each));
}
