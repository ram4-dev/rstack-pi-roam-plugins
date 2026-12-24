// How much of the memory may come with every request, and what a page needs seeing to: for the prompt and the panel.

import type { Book } from "./contract.ts";
import { PAGE_LONG, PAGE_OLD_MS, type PageLine } from "./wiki-contract.ts";

/**
 * How long all of it should be, in characters (some 3,000 tokens). The index and the issues are cut to their part, in
 * the index each page at least by its name; the mission and the rules never: past the whole the captain is told, and
 * its owner sees it in the panel.
 */
export const ALWAYS_MAX = 12_000;
export const INDEX_MAX = 4_000;
export const ISSUES_MAX = 3_000;
/** What the mission and the rules may take before all of it is too long. */
export const RULES_MAX = ALWAYS_MAX - INDEX_MAX - ISSUES_MAX;

export const isOver = ({ mission, rules }: Pick<Book, "mission" | "rules">) =>
	mission.length + rules.length > RULES_MAX;

export const PAGE_MARKS = ["old", "long", "like", "undescribed"] as const;
export type PageMark = (typeof PAGE_MARKS)[number];

/** What a page needs, for the index and the panel. */
export function marksOf(page: PageLine, now: number): PageMark[] {
	const { at, checked, chars, like, described } = page;
	const newest = Math.max(at, checked);
	const all = {
		old: newest > 0 && now - newest > PAGE_OLD_MS,
		long: chars > PAGE_LONG,
		like,
		undescribed: !described,
	};
	return PAGE_MARKS.filter((mark) => Boolean(all[mark]));
}
