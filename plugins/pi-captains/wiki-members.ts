// The logbook's members about the captain's pages and files. Every change of one captain's goes in line, so each is
// made on what the one before left; and the notes of the book follow the pages, all as one text.

import { createHash } from "node:crypto";
import {
	type Caller,
	type Ctx,
	epochNow,
	forbidden,
	type IdOf,
	invalid,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import type { Book, BookFile, LogbookKind } from "./contract.ts";
import { lines } from "./lines.ts";
import {
	changed,
	dated,
	dropPage,
	editPage,
	indexOf,
	joinNotes,
	PageRefused,
	pageName,
	pagesOf,
	putPage,
	restorePage,
	type Writer,
	withFile,
	withKnown,
	withUsed,
	writeNotes,
} from "./wiki.ts";
import {
	type DropPage,
	type EditPage,
	type FileKey,
	type FindTexts,
	type FoundLine,
	isFile,
	type Page,
	type PageAct,
	type PageBy,
	type PageSaved,
	type PagesRead,
	type PageVersion,
	type PutPage,
	type StoredPage,
	type TextFound,
	type Wiki,
	type WikiIndex,
} from "./wiki-contract.ts";
import { alsoSaid, findText } from "./wiki-find.ts";
import { wholePages } from "./wiki-marks.ts";

type Root = Ctx<PiRoamPrincipal>;
type LogbookId = IdOf<typeof LogbookKind>;
type Value<T> = {
	readonly value: { readonly value: T };
	readonly update: (fn: (now: T) => T, ctx: Root) => Promise<null>;
};
type Logbook = {
	readonly thing: LogbookId;
	readonly caller: Caller;
	readonly book: Value<Book>;
	readonly kept: Value<Wiki>;
};

const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const inLine = lines<LogbookId>();
const NOBODY: PageBy = { kind: "before", person: null };

export function wikiMembers({ thing, caller, book, kept }: Logbook) {
	let last: { readonly kept: Wiki; readonly notes: string; readonly wiki: Wiki; index?: WikiIndex } | undefined;
	/** The pages there are: what is kept, or the notes of a logbook that has none yet or that older code wrote to. */
	const current = () => {
		const now = kept.value.value;
		const { notes } = book.value.value;
		if (last?.kept !== now || last.notes !== notes) last = { kept: now, notes, wiki: pagesOf(now, notes, hash) };
		return last;
	};
	const index = () => {
		const now = current();
		now.index ??= indexOf(now.wiki);
		return now.index;
	};
	const isCaptain = () => caller.kind === "agent" && caller.session === book.value.value.captain;
	/** Who writes; refuses agents other than the captain. */
	const writer = (): Writer => {
		if (caller.kind === "agent" && !isCaptain()) throw forbidden("collies: only the collie itself does this");
		const by: PageBy =
			caller.kind === "person"
				? { kind: "person", person: caller.person }
				: { kind: caller.kind === "agent" ? "captain" : "server", person: null };
		return { by, at: epochNow() };
	};
	const store = async (wiki: Wiki, ctx: Root): Promise<void> => {
		const { notes } = book.value.value;
		const next = joinNotes(wiki.pages);
		// Both are told, so that one written without the other, by a server that stopped in between, is no one's change.
		await kept.update(() => ({ ...dated(wiki, epochNow()), notes: { now: hash(next), was: hash(notes) } }), ctx);
		if (next !== notes)
			await book.update((all) => {
				all.notes = next;
				return all;
			}, ctx);
	};
	const refusing = <T>(work: () => T): T => {
		try {
			return work();
		} catch (error) {
			throw error instanceof PageRefused ? invalid("args", `collies: ${error.message}`) : error;
		}
	};
	const change = (work: (wiki: Wiki, who: Writer) => ReturnType<typeof putPage>, ctx: Root): Promise<PageSaved> => {
		const who = writer();
		return inLine(thing, async () => {
			const before = current().wiki;
			const done = refusing(() => work(before, who));
			if ("now" in done) return { kind: "changed", now: done.now === null ? null : shown(done.now) };
			const key = done.page?.key;
			await store(isCaptain() && key !== undefined ? withUsed(done.wiki, [key]) : done.wiki, ctx);
			if (done.page === null) return { kind: "saved", page: null };
			const { page } = done;
			const was = before.pages.find((each) => each.key === key);
			const notes = [
				pinNote(page),
				was?.text === page.text ? undefined : alsoNote(alsoSaid(before.pages, was, page)),
			];
			const note = notes.filter((each) => each !== undefined).join("\n");
			return { kind: "saved", page: shown(page), ...(note === "" ? {} : { note }) };
		});
	};
	/** Where else something was said of what a page now says anew. */
	const alsoNote = (lines: readonly FoundLine[]): string | undefined =>
		lines.length === 0
			? undefined
			: [
					"Other pages say something of this too. Where one says what no longer holds, change it now (read_pages gives its `rev`); leave what still holds:",
					...lines.map(({ page, line, text, sources }) => {
						const from = sources === undefined ? "" : ` {data from ${sources.join(", ")}}`;
						return `- ${page}, line ${line}${from}: ${text}`;
					}),
				].join("\n");
	/** Why a pinned page doesn't come whole. */
	const pinNote = ({ key, pinned, sources }: StoredPage): string | undefined => {
		if (!pinned || wholePages(book.value.value, index(), epochNow()).has(key)) return undefined;
		return sources.length > 0
			? "Pinned, but it does not come with your requests: it holds text from others. It stays in the index."
			: "Pinned, but there is no room for it whole in what comes with every request: it stays in the index, uncut. Shorten it, or unpin another.";
	};

	const file = (key: FileKey): Page => {
		const { rev, at, by, act } = current().wiki.files.find((each) => each.key === key) ?? {
			rev: 0,
			at: 0,
			by: NOBODY,
			act: "made" as const,
		};
		return {
			key,
			name: key,
			rev,
			at,
			by: { ...by },
			act,
			about: "",
			when: "",
			text: book.value.value[key],
			sources: [],
			pinned: false,
		};
	};
	/** In line: writes file `key`, what it was going to the history. */
	const storeFile = async (key: FileKey, next: string, act: PageAct, who: Writer, ctx: Root): Promise<void> => {
		const before = book.value.value[key];
		if (next === before) return;
		await book.update((all) => {
			all[key] = next;
			return all;
		}, ctx);
		// After it: a server that stops in between loses a line of history, never the text.
		await store(withFile(current().wiki, key, before, act, who), ctx);
	};

	/** In line: the collie has these files before it as they are now. */
	const know = async (keys: readonly FileKey[], ctx: Root): Promise<void> => {
		if (!isCaptain()) return;
		const now = current().wiki;
		const next = keys.reduce((wiki, key) => withKnown(wiki, key, file(key).rev), now);
		if (next !== now) await store(next, ctx);
	};

	return {
		wiki: index,
		/** A whole file, as `write` and `setFile` take it. */
		setWhole: (
			key: BookFile,
			text: string,
			seen: number | undefined,
			ctx: Root,
		): Promise<{ replaced: Page | null }> => {
			const who = writer();
			return inLine(thing, async () => {
				if (key === "notes") {
					const before = current().wiki;
					const next = writeNotes(before, text, who);
					if (next !== before) await store(next, ctx);
					return { replaced: null };
				}
				const was = file(key);
				const known = Math.max(seen ?? 0, current().wiki.known.find((each) => each.key === key)?.rev ?? 0);
				// A person's words are its orders: gone unread, the collie is told them, also when it changed a part since.
				const isUnread =
					isCaptain() &&
					was.text !== text &&
					[was, ...current().wiki.past.filter((each) => each.key === key)].some(
						({ by, rev }) => by.kind === "person" && rev > known,
					);
				await storeFile(key, text, "changed", who, ctx);
				await know([key], ctx);
				return { replaced: isUnread ? was : null };
			});
		},
		members: {
			readPages: async ({ pages }: { readonly pages: readonly string[] }, ctx: Root): Promise<PagesRead> => {
				const found: Page[] = [];
				const missing: string[] = [];
				const { wiki } = current();
				for (const asked of new Set(pages.map((each) => pageName(each) || each))) {
					const page = wiki.pages.find(({ name }) => name === asked);
					if (page !== undefined) found.push(shown(page));
					else if (isFile(asked)) found.push(file(asked));
					else missing.push(asked);
				}
				const keys = found.flatMap(({ key }) => (isFile(key) ? [] : [key]));
				const files = found.filter(({ key }) => isFile(key));
				if (isCaptain())
					await inLine(thing, async () => {
						const now = current().wiki;
						const next = files.reduce((wiki, { key, rev }) => withKnown(wiki, key, rev), withUsed(now, keys));
						if (next !== now) await store(next, ctx);
					});
				return { pages: found, missing };
			},
			/** What it finds is not read: the pages in use stay as they were. */
			findTexts: async ({ texts }: FindTexts): Promise<TextFound[]> =>
				[...new Set(texts)].map((text) => findText(current().wiki.pages, text)),
			putPage: (asked: PutPage, ctx: Root) => change((wiki, who) => putPage(wiki, asked, who), ctx),
			editPage: (asked: EditPage, ctx: Root): Promise<PageSaved> => {
				const key = pageName(asked.page);
				if (!isFile(key)) return change((wiki, who) => editPage(wiki, asked, who), ctx);
				const who = writer();
				if (key === "mission" && isCaptain()) throw forbidden("collies: only its owner changes the mission");
				const { edits, append, rev } = asked;
				if (edits === undefined && append === undefined)
					throw invalid("args", `collies: \`${key}\` takes only edits and append`);
				return inLine(thing, async () => {
					const now = file(key);
					if (rev !== undefined && rev !== now.rev) return { kind: "changed", now };
					await storeFile(
						key,
						refusing(() => changed(now.text, edits, append)),
						"changed",
						who,
						ctx,
					);
					if (rev !== undefined) await know([key], ctx);
					return { kind: "saved", page: file(key) };
				});
			},
			dropPage: (asked: DropPage, ctx: Root) => change((wiki, who) => dropPage(wiki, asked, who), ctx),
			pageHistory: async ({ key }: { readonly key: string }): Promise<PageVersion[]> => {
				const { wiki } = current();
				const page = isFile(key) ? file(key) : wiki.pages.find((each) => each.key === key);
				const past = wiki.past.filter((each) => each.key === key).reverse();
				return [...(page === undefined ? [] : [page]), ...past].map(version);
			},
			restorePage: async (
				{ key, rev }: { readonly key: string; readonly rev: number },
				ctx: Root,
			): Promise<null> => {
				const who = writer();
				await inLine(thing, async () => {
					const { wiki } = current();
					if (!isFile(key)) return store(refusing(() => restorePage(wiki, key, rev, who)).wiki, ctx);
					const old = wiki.past.find((each) => each.key === key && each.rev === rev);
					if (old === undefined) throw invalid("args", "collies: that version is not kept any more");
					return storeFile(key, old.text, "restored", who, ctx);
				});
				return null;
			},
		},
	};
}

function version({
	rev,
	at,
	by,
	act,
	name,
	about,
	when,
	text,
	sources,
}: Omit<StoredPage, "key" | "checked" | "pinned">): PageVersion {
	return { rev, at, by: { ...by }, act, name, about, when, text, sources: [...sources] };
}

const shown = (page: StoredPage): Page => ({ key: page.key, ...version(page), pinned: page.pinned });
