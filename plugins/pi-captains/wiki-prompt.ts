// What of the captain's memory comes with every request: its mission, its rules, the index of its pages and its open
// issues, each a section of its own, so a change of one sends that one again and not the rest.

import { shownText } from "@earendil-works/pi-roam/v1/worker/harness";
import type { Book } from "./contract.ts";
import { PAGE_LONG, PAGE_OLD_MS, type PageLine, type WikiIndex } from "./wiki-contract.ts";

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

/** `text` up to a word's end near `most`. */
function short(text: string, most: number): string {
	return text.length <= most ? text : `${text.slice(0, most).replace(/\s+\S*$/, "")}…`;
}

function lineOf(page: PageLine, now: number, most: number): string {
	const marks = marksOf(page, now).map((mark) => (mark === "like" ? `like ${page.like}` : mark));
	const from = page.sources.length === 0 ? "" : ` {holds data from ${short(page.sources.join(", "), 80)}}`;
	const about = page.about === "" ? "" : `: ${short(page.about, most)}`;
	const when = page.when === "" ? "" : ` | Read when: ${short(page.when, most)}`;
	return `- ${page.name}${about}${when}${marks.length === 0 ? "" : ` [${marks.join(", ")}]`}${from}`;
}

/** The index as text: whole lines while they fit, then shorter ones, then names alone; never a page left out. */
export function indexText({ pages }: WikiIndex, now: number): string {
	if (pages.length === 0) return "No pages yet.";
	for (const most of [300, 120, 60]) {
		const text = pages.map((page) => lineOf(page, now, most)).join("\n");
		if (text.length <= INDEX_MAX) return text;
	}
	return `Too many pages to describe each: join some.\n${pages.map(({ name }) => name).join(", ")}`;
}

export function memoryPrompt(book: Book, wiki: WikiIndex, now: number): string {
	return [
		indexText(wiki, now),
		"- crew: the rules every crew session gets | Read when: you change them, or your brief may repeat or contradict them",
		...(isOver(book)
			? [
					"Your mission and rules are longer than what should come with every request. Nothing was cut. Propose to your owner which rules to shorten, or to move to a page.",
				]
			: []),
	].join("\n");
}

/**
 * The pages the captain was using when its context began, after a compaction or a handoff: what it read of them is gone.
 * The same words for as long as the context lasts, for `shown` has them until then.
 */
export function usedPrompt(key: string, { used }: WikiIndex, shown: Readonly<Record<string, string>>): string {
	return (
		shownText(shown, key) ??
		(used.length === 0
			? "Pages you were using before this context: none."
			: `Pages you were using before this context, newest first: ${used.join(", ")}. If their text is not above, you no longer have it: read those you need again before you rely on them.`)
	);
}

export const fileText = (text: string, empty: string) => (text.trim() === "" ? empty : text);
