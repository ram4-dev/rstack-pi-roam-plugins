// How much of the memory may come with every request, and what a page needs seeing to: for the prompt and the panel.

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

function lineOf(page: PageLine, now: number, most: number, whole: ReadonlySet<string>): string {
	if (whole.has(page.key)) return `- ${page.name} [pinned: whole below]`;
	const marks: string[] = marksOf(page, now).map((mark) => (mark === "like" ? `like ${page.like}` : mark));
	if (page.pinned) marks.push(page.sources.length > 0 ? "pinned, but holds others' text" : "pinned, but no room");
	const from = page.sources.length === 0 ? "" : ` {holds data from ${short(page.sources.join(", "), 80)}}`;
	const about = page.about === "" ? "" : `: ${short(page.about, most)}`;
	const when = page.when === "" ? "" : ` | Read when: ${short(page.when, most)}`;
	return `- ${page.name}${about}${when}${marks.length === 0 ? "" : ` [${marks.join(", ")}]`}${from}`;
}

const NONE: ReadonlySet<string> = new Set();

/** The index as text: whole lines while they fit, then shorter ones, then names alone; never a page left out. */
export function indexText({ pages }: Pick<WikiIndex, "pages">, now: number, whole: ReadonlySet<string> = NONE): string {
	if (pages.length === 0) return "No pages yet.";
	for (const most of [300, 120, 60]) {
		const text = pages.map((page) => lineOf(page, now, most, whole)).join("\n");
		if (text.length <= INDEX_MAX) return text;
	}
	return `Too many pages to describe each: join some.\n${pages.map(({ name }) => name).join(", ")}`;
}

/**
 * The pinned pages that come whole, by key: each in turn while all that always comes stays within its room. One that
 * doesn't fit is not cut: it stays a line of the index, which says so. Nor does one with others' words come, for what is
 * here is read as instructions.
 */
export function wholePages(
	book: Pick<Book, "mission" | "rules" | "issues">,
	wiki: WikiIndex,
	now: number,
): Set<string> {
	const whole = new Set<string>();
	if (!wiki.pages.some(({ pinned }) => pinned)) return whole;
	// The index at its longest: as if none came.
	let room =
		ALWAYS_MAX -
		book.mission.length -
		book.rules.length -
		indexText(wiki, now).length -
		(issuesPrompt(book)?.length ?? 0);
	for (const page of wiki.pages) {
		if (!page.pinned || page.text === null) continue;
		const size = pinnedText(page).length;
		if (size > room) continue;
		room -= size;
		whole.add(page.key);
	}
	return whole;
}

export const pinnedText = ({ name, rev, text }: Pick<PageLine, "name" | "rev" | "text">) =>
	`<page name="${name}" rev="${rev}">\n${text ?? ""}\n</page>`;

/** What needs a look first; `todo` last. */
const BY_NEED = ["blocked", "review", "doing", "todo"];

/** The open issues, a section of their own: they change more often than the rest. */
export function issuesPrompt(book: Pick<Book, "issues">): string | undefined {
	if (book.issues.length === 0) return undefined;
	const open = book.issues
		.filter((issue) => issue.status !== "done")
		.sort((a, b) => BY_NEED.indexOf(a.status) - BY_NEED.indexOf(b.status));
	const done = book.issues.length - open.length;
	const lines: string[] = [];
	let room = ISSUES_MAX;
	for (const { id, status, title, session } of open) {
		const line = `#${id} [${status}] ${title}${session === null ? "" : ` (session ${session})`}`;
		room -= line.length + 1;
		if (room < 0) break;
		lines.push(line);
	}
	const left = open.length - lines.length;
	return [
		"Your open issues in the logbook:",
		...(open.length === 0 ? ["none"] : lines),
		...(left === 0 ? [] : [`${left} more: list_issues.`]),
		...(done === 0 ? [] : [`${done} done.`]),
	].join("\n");
}
