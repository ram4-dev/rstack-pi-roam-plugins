// The captain's pages as values: how notes become pages and pages notes again, each change of one, and what the index
// says of them. No I/O; the server keeps what these give (`wiki-members.ts`).

import { plainStart } from "./plain.ts";
import {
	type EditPage,
	HISTORY_MAX,
	isFile,
	PAGE_MAX,
	PAGES_MAX,
	type Page,
	type PageAct,
	type PageBy,
	type PageLine,
	type PutPage,
	type StoredPage,
	sourcesWith,
	VERSIONS_MAX,
	WIKI_MAX,
	type Wiki,
	type WikiIndex,
} from "./wiki-contract.ts";
import { ALWAYS_MAX } from "./wiki-marks.ts";

export const EMPTY_WIKI: Wiki = { next: 1, pages: [], past: [], files: [], known: [], used: [], notes: null };

/** Where notes without a title of their own go. */
export const UNTITLED = "general";
/** Names that mean something else to the captain's tools. */
const RESERVED = ["mission", "rules", "crew", "index", "notes"];
const USED_MAX = 6;
const NAME_MAX = 60;

/** A change that can't be done, in words for whoever asked it. */
export class PageRefused extends Error {}

/** A name as pages have it: lowercase words joined by dashes, no accents, so it is found however it is written. */
export function pageName(typed: string): string {
	return typed
		.normalize("NFD")
		.replace(/\p{M}+/gu, "")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "-")
		.slice(0, NAME_MAX)
		.replace(/^-+|-+$/g, "");
}

/** Notes cut before each `##` title, nothing added or lost: the pieces joined are the notes. */
export function splitNotes(notes: string): { readonly title: string | null; readonly text: string }[] {
	const pieces: { title: string | null; text: string }[] = [];
	let fence: string | undefined;
	for (const line of notes.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
		const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
		if (fence === undefined) fence = mark;
		// A block of code ends with as many of the same marks, alone: a `##` inside it is no title.
		else if (mark?.startsWith(fence) && line.trim() === mark) fence = undefined;
		const title = fence === undefined ? /^##[ \t]+(.*?)[ \t#]*\r?\n?$/.exec(line)?.[1] : undefined;
		const last = pieces.at(-1);
		if (title !== undefined && last?.title === null && last.text.trim() === "") {
			// Blank lines before the first title are part of it.
			last.title = title;
			last.text += line;
		} else if (title !== undefined) pieces.push({ title, text: line });
		else if (last === undefined) pieces.push({ title: null, text: line });
		else last.text += line;
	}
	return pieces;
}

const titled = (text: string) => /^\s*##[ \t]/.test(text);
/** The line a text starts with, its title where it has one. */
const firstLine = (text: string) => text.trimStart().split("\n", 1)[0]!.trimEnd();
/** The same but for a line's end, which joining pages may add. */
const isSame = (a: string, b: string) => a === b || a === `${b}\n` || `${a}\n` === b;

/** The pages as one text, as the notes were: what an older version of the plugin reads, and gives back. */
export function joinNotes(pages: readonly Pick<Page, "name" | "text">[]): string {
	let all = "";
	for (const { name, text } of pages) {
		if (all !== "" && !all.endsWith("\n")) all += "\n";
		all += titled(text) || (all === "" && name === UNTITLED) ? text : `## ${name}\n${text}`;
	}
	return all;
}

function freeName(wanted: string, taken: readonly string[]): string {
	const base = wanted === "" ? UNTITLED : wanted;
	const isTaken = (name: string) => taken.includes(name) || RESERVED.includes(name);
	let name = base;
	for (let n = 2; isTaken(name); n++) name = `${base}-${n}`;
	return name;
}

export type Writer = { readonly by: PageBy; readonly at: number };

const find = (wiki: Wiki, typed: string) => wiki.pages.find(({ name }) => name === pageName(typed));

function past({ checked: _checked, pinned: _pinned, ...page }: StoredPage): Wiki["past"][number] {
	return page;
}

/** Drops the oldest versions past what is kept; what is left of a deleted page goes last. */
function trimmed(all: Wiki["past"], pages: readonly StoredPage[]): Wiki["past"] {
	const kept = [...all];
	const perKey = new Map<string, number>();
	for (const { key } of kept) perKey.set(key, (perKey.get(key) ?? 0) + 1);
	let chars = kept.reduce((sum, { text }) => sum + text.length, 0);
	const drop = (at: number) => {
		const [gone] = kept.splice(at, 1);
		perKey.set(gone!.key, perKey.get(gone!.key)! - 1);
		chars -= gone!.text.length;
	};
	for (let at = 0; at < kept.length; )
		if (perKey.get(kept[at]!.key)! > VERSIONS_MAX) drop(at);
		else at++;
	const alive = new Set(pages.map(({ key }) => key));
	while (chars > HISTORY_MAX) {
		const spare = kept.findIndex(({ key }) => alive.has(key) || isFile(key) || perKey.get(key)! > 1);
		drop(spare === -1 ? 0 : spare);
	}
	return kept;
}

/** `wiki` with `page` in the place of the one of its key, which goes to the history. */
function withPage(wiki: Wiki, page: Omit<StoredPage, "rev">): { wiki: Wiki; page: StoredPage } {
	const written: StoredPage = { ...page, rev: wiki.next };
	const before = wiki.pages.find(({ key }) => key === page.key);
	if (before === undefined && wiki.pages.length >= PAGES_MAX)
		throw new PageRefused(`there are ${PAGES_MAX} pages, the most there can be: join some first`);
	const pages =
		before === undefined ? [...wiki.pages, written] : wiki.pages.map((each) => (each === before ? written : each));
	if (written.text.length > PAGE_MAX) throw new PageRefused(`a page takes at most ${PAGE_MAX} characters`);
	const size = (all: readonly StoredPage[]) => all.reduce((sum, { text }) => sum + text.length, 0);
	if (size(pages) > WIKI_MAX && size(pages) > size(wiki.pages))
		throw new PageRefused(`the pages take ${WIKI_MAX} characters together at most: shorten or delete some first`);
	return {
		wiki: {
			...wiki,
			next: wiki.next + 1,
			pages,
			past: before === undefined ? wiki.past : trimmed([...wiki.past, past(before)], pages),
		},
		page: written,
	};
}

/**
 * Writes notes whole, as `write` always took them: each `##` part goes to the page of its title, made when there is
 * none. Pages the text doesn't name stay: whoever writes may not have read them.
 */
export function writeNotes(wiki: Wiki, notes: string, { by, at }: Writer): Wiki {
	let next = wiki;
	const taken = new Set<string>();
	for (const { title, text } of splitNotes(notes)) {
		const wanted = title === null ? UNTITLED : pageName(title) || UNTITLED;
		// The page whose title this is; else the one of its name, once: two parts may have one title.
		const free = next.pages.filter(({ key }) => !taken.has(key));
		const own =
			(title === null ? undefined : free.find((page) => firstLine(page.text) === firstLine(text))) ??
			free.find(({ name }) => name === wanted);
		if (own !== undefined) {
			taken.add(own.key);
			if (isSame(own.text, text) || isSame(joinNotes([own]), text)) continue;
			next = withPage(next, { ...own, text, by, at, checked: at, act: "changed" }).wiki;
			continue;
		}
		if (text.trim() === "") continue;
		const name = freeName(
			wanted,
			next.pages.map((page) => page.name),
		);
		const key = String(next.next);
		taken.add(key);
		// Never refused for their number: these are notes that are there already, or that `write` always took.
		const page: StoredPage = {
			key,
			rev: next.next,
			at,
			by,
			act: "made",
			name,
			about: "",
			when: "",
			text,
			sources: [],
			checked: at,
			pinned: false,
		};
		next = { ...next, next: next.next + 1, pages: [...next.pages, page] };
	}
	return next;
}

/** The pages a logbook has, from what is kept of them and its notes, which an older version may have written since. */
export function pagesOf(wiki: Wiki, notes: string, hash: (text: string) => string): Wiki {
	if (wiki.notes !== null) {
		const now = hash(notes);
		if (now === wiki.notes.now || now === wiki.notes.was) return wiki;
	}
	return writeNotes(wiki, notes, { by: { kind: "before", person: null }, at: 0 });
}

/** Pages from before there were any count their age from the first time they are kept. */
export function dated(wiki: Wiki, at: number): Wiki {
	if (wiki.pages.every(({ checked }) => checked > 0)) return wiki;
	return { ...wiki, pages: wiki.pages.map((page) => (page.checked > 0 ? page : { ...page, checked: at })) };
}

/** Whether a change goes on: `false` when the page isn't as whoever asks it read it. */
const isRead = (page: StoredPage | undefined, rev: number | undefined) =>
	page === undefined ? rev === undefined : page.rev === rev;

type Done = { readonly wiki: Wiki; readonly page: StoredPage | null };
type Stale = { readonly now: StoredPage | null };

export function putPage(wiki: Wiki, asked: PutPage, { by, at }: Writer): Done | Stale {
	const page = find(wiki, asked.page);
	if (!isRead(page, asked.rev)) return { now: page ?? null };
	const name = page?.name ?? newName(asked.page);
	const { text, about, when, source } = asked;
	return withPage(wiki, {
		key: page?.key ?? String(wiki.next),
		at,
		by,
		act: page === undefined ? "made" : "changed",
		name,
		about: line(about) ?? page?.about ?? "",
		when: line(when) ?? page?.when ?? "",
		text,
		// The captain's whole new text is its own words, unless it says otherwise; a person's leaves what is known.
		sources: sourcesWith(by.kind === "captain" ? [] : (page?.sources ?? []), line(source)),
		checked: at,
		pinned: page?.pinned ?? false,
	});
}

export function editPage(wiki: Wiki, asked: EditPage, { by, at }: Writer): Done | Stale {
	const { edits, append, rename, about, when, checked, pin, source, rev } = asked;
	const page = find(wiki, asked.page);
	const onlyAdds = edits === undefined && rename === undefined && about === undefined && when === undefined;
	// Adding at the end and pinning step on nothing, so they need no page read before.
	const free =
		(append !== undefined || pin !== undefined) &&
		checked === undefined &&
		onlyAdds &&
		rev === undefined &&
		page !== undefined;
	if (page === undefined || !(free || isRead(page, rev))) return { now: page ?? null };
	const renamed = rename === undefined ? page.name : newName(rename);
	if (wiki.pages.some((each) => each !== page && each.name === renamed))
		throw new PageRefused(`there is a page "${renamed}" already`);
	const next = {
		...page,
		name: renamed,
		about: line(about) ?? page.about,
		when: line(when) ?? page.when,
		text: changed(page.text, edits, append),
		sources: sourcesWith(page.sources, line(source)),
		pinned: pin ?? page.pinned,
	};
	const isAsWas =
		next.name === page.name &&
		next.about === page.about &&
		next.when === page.when &&
		next.text === page.text &&
		next.sources.length === page.sources.length;
	if (isAsWas) {
		if (checked !== true && pin === undefined)
			throw new PageRefused("nothing to change: give edits, append, rename, about, when, pin or checked");
		// No new version: its words are the same.
		const seen = { ...page, pinned: next.pinned, checked: checked === true ? at : page.checked };
		return { wiki: { ...wiki, pages: wiki.pages.map((each) => (each === page ? seen : each)) }, page: seen };
	}
	const act: PageAct = next.text === page.text && next.name !== page.name ? "renamed" : "changed";
	return withPage(wiki, { ...next, at, by, act, checked: at });
}

export function dropPage(
	wiki: Wiki,
	asked: { readonly page: string; readonly rev?: number },
	{ by, at }: Writer,
): Done | Stale {
	const page = find(wiki, asked.page);
	if (page === undefined || !isRead(page, asked.rev)) return { now: page ?? null };
	const pages = wiki.pages.filter((each) => each !== page);
	const gone = { ...past(page), at, by, act: "deleted" as const, rev: wiki.next };
	return {
		wiki: {
			...wiki,
			next: wiki.next + 1,
			pages,
			past: trimmed([...wiki.past, past(page), gone], pages),
			used: wiki.used.filter((key) => key !== page.key),
		},
		page: null,
	};
}

/** Brings an earlier version back as a new one; the page too, when it was deleted. */
export function restorePage(wiki: Wiki, key: string, rev: number, { by, at }: Writer): Done {
	const old = wiki.past.find((each) => each.key === key && each.rev === rev);
	if (old === undefined) throw new PageRefused("that version is not kept any more");
	const page = wiki.pages.find((each) => each.key === key);
	const others = wiki.pages.filter((each) => each !== page).map(({ name }) => name);
	const name = page?.name ?? freeName(old.name, others);
	const { about, when, text, sources } = old;
	return withPage(wiki, {
		key,
		at,
		by,
		act: "restored",
		name,
		about,
		when,
		text,
		sources,
		checked: at,
		pinned: page?.pinned ?? false,
	});
}

/** Keeps `text`, what file `key` was until now, in its history. */
export function withFile(wiki: Wiki, key: string, text: string, act: PageAct, { by, at }: Writer): Wiki {
	const head = wiki.files.find((each) => each.key === key);
	const first = head === undefined;
	const before = head ?? {
		key,
		rev: wiki.next,
		at: 0,
		by: { kind: "before" as const, person: null },
		act: "made" as const,
	};
	const rev = wiki.next + (first ? 1 : 0);
	const old = { ...before, name: key, about: "", when: "", text, sources: [] };
	return {
		...wiki,
		next: rev + 1,
		files: [...wiki.files.filter((each) => each !== head), { key, rev, at, by, act }],
		past: trimmed([...wiki.past, old], wiki.pages),
	};
}

/** The collie knows file `key` as it is at `rev`. */
export function withKnown(wiki: Wiki, key: string, rev: number): Wiki {
	const was = wiki.known.find((each) => each.key === key);
	if ((was?.rev ?? 0) >= rev) return wiki;
	return { ...wiki, known: [...wiki.known.filter((each) => each !== was), { key, rev }] };
}

export function withUsed(wiki: Wiki, keys: readonly string[]): Wiki {
	const used = [...new Set([...keys, ...wiki.used])].slice(0, USED_MAX);
	return used.length === wiki.used.length && used.every((key, at) => key === wiki.used[at]) ? wiki : { ...wiki, used };
}

/** Exact changes, one after another, then what goes at the end on a line of its own. */
export function changed(text: string, edits: EditPage["edits"], append: string | undefined): string {
	let next = text;
	for (const { old, new: by } of edits ?? []) {
		const at = next.indexOf(old);
		if (at === -1)
			throw new PageRefused(`this text is not there exactly as given, so nothing was changed: ${quote(old)}`);
		if (next.indexOf(old, at + 1) !== -1)
			throw new PageRefused(
				`this text is there more than once, so nothing was changed; give more of it: ${quote(old)}`,
			);
		next = next.slice(0, at) + by + next.slice(at + old.length);
	}
	if (append === undefined) return next;
	return `${next}${next === "" || next.endsWith("\n") ? "" : "\n"}${append}`;
}

const quote = (text: string) => JSON.stringify(text.length > 200 ? `${text.slice(0, 200)}…` : text);

function newName(typed: string): string {
	const name = pageName(typed);
	if (name === "") throw new PageRefused(`"${typed}" has no letter or number to name a page with`);
	if (RESERVED.includes(name)) throw new PageRefused(`"${name}" names something else here: choose another name`);
	return name;
}

/** One line, with nothing that could pass for a tag of the prompt. */
const line = (text: string | undefined) => text?.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();

/** Each page's words in threes, to tell how much of one is in another. */
function threes(text: string): Set<string> {
	const words = wordsOf(text);
	const all = new Set<string>();
	for (let at = 0; at + 2 < words.length; at++) all.add(`${words[at]} ${words[at + 1]} ${words[at + 2]}`);
	return all;
}
const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

const THREES_MIN = 15;
const LIKE = 0.6;

/** For each page, the first other one that holds most of the smaller of the two. */
function alike(pages: readonly StoredPage[]): Map<string, string> {
	const sets = pages.map(({ text }) => threes(text));
	const found = new Map<string, string>();
	for (let a = 0; a < pages.length; a++)
		for (let b = a + 1; b < pages.length; b++) {
			const [small, big] = sets[a]!.size < sets[b]!.size ? [sets[a]!, sets[b]!] : [sets[b]!, sets[a]!];
			if (small.size < THREES_MIN) continue;
			let shared = 0;
			for (const each of small) if (big.has(each)) shared++;
			if (shared / small.size < LIKE) continue;
			if (!found.has(pages[a]!.key)) found.set(pages[a]!.key, pages[b]!.name);
			if (!found.has(pages[b]!.key)) found.set(pages[b]!.key, pages[a]!.name);
		}
	return found;
}

/** What stands for a page nobody described: how it starts, less its title. Never the words of others. */
function startOf({ text, sources }: StoredPage): string {
	if (sources.length > 0) return "";
	return line(plainStart(titled(text) ? text.trimStart().replace(/^.*\n?/, "") : text, 110)) ?? "";
}

/** The index, made from the pages: it can name none that isn't there, nor miss one. */
export function indexOf(wiki: Wiki): WikiIndex {
	const like = alike(wiki.pages);
	const alive = new Set(wiki.pages.map(({ key }) => key));
	const gone = new Map<string, WikiIndex["gone"][number]>();
	for (const { key, name, rev, at, by } of wiki.past)
		if (!alive.has(key) && !isFile(key)) gone.set(key, { key, name, rev, at, by });
	return {
		pages: wiki.pages.map((page): PageLine => {
			const { key, name, about, when, text, rev, at, checked, by, sources, pinned } = page;
			return {
				key,
				name,
				about: about === "" ? startOf(page) : about,
				when,
				described: about !== "",
				chars: text.length,
				rev,
				at,
				checked,
				by: { ...by },
				sources: [...sources],
				like: like.get(key) ?? null,
				pinned,
				text: pinned && sources.length === 0 && text.length <= ALWAYS_MAX ? text : null,
			};
		}),
		gone: [...gone.values()].reverse(),
		files: wiki.files.map(({ key, rev }) => ({ key, rev })),
		used: wiki.used.flatMap((key) => wiki.pages.find((page) => page.key === key)?.name ?? []),
	};
}
