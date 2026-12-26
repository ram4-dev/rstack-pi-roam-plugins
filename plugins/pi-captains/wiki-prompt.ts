// What of the captain's memory comes with every request: its mission, its rules, the index of its pages and its open
// issues, each a section of its own, so a change of one sends that one again and not the rest.

import { shownText } from "@earendil-works/pi-roam/v1/worker/harness";
import type { Book } from "./contract.ts";
import type { WikiIndex } from "./wiki-contract.ts";
import { indexText, isOver, pinnedText, wholePages } from "./wiki-marks.ts";

/** `used`: the pages whose lines come first where there is no room for all (`usedBefore`). */
export function memoryPrompt(book: Book, wiki: WikiIndex, now: number, used: readonly string[] = []): string {
	return [
		indexText(wiki, now, wholePages(book, wiki, now), used),
		"- crew: the rules every flock session gets | Read when: you change them, or your brief may repeat or contradict them",
		...(isOver(book)
			? [
					"Your mission and rules are longer than what should come with every request. Nothing was cut. Propose to your owner which rules to shorten, or to move to a page.",
				]
			: []),
	].join("\n");
}

/** The pinned pages there is room for, whole; the index says which are not here. */
export function pinnedPrompt(book: Book, wiki: WikiIndex, now: number): string | undefined {
	const whole = wholePages(book, wiki, now);
	if (whole.size === 0) return undefined;
	return [
		"Your pinned pages, as they are now:",
		...wiki.pages.filter(({ key }) => whole.has(key)).map(pinnedText),
	].join("\n");
}

/** The rules, with the version they are at: `rev` of a change of them. */
export function rulesPrompt(book: Book, wiki: WikiIndex | undefined): string {
	return `${fileText(book.rules, "Empty.")}\n(rev ${revOf(wiki, "rules")})`;
}
export const revOf = (wiki: WikiIndex | undefined, file: string) =>
	wiki?.files.find(({ key }) => key === file)?.rev ?? 0;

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

/** The same pages, by name, for the index: as they were when the context began, so reading a page changes no line. */
export function usedBefore(
	key: string,
	{ used }: WikiIndex,
	shown: Readonly<Record<string, string>>,
): readonly string[] {
	const before = shownText(shown, key);
	if (before === undefined) return used;
	return /newest first: ([^\n]*?)\. If/.exec(before)?.[1]?.split(", ") ?? [];
}

export const fileText = (text: string, empty: string) => (text.trim() === "" ? empty : text);
