// The captain's memory on the wire: pages, one per topic, and the index made from them. Only the index travels with
// every request; the text of a page is read when it is needed.

import { arr, bool, int, nul, obj, oneOf, opt, PersonId, type Static, str, union } from "@earendil-works/pi-roam/v1";

/** The longest text of a page, as a file's of the logbook. */
export const PAGE_MAX = 60_000;
/** From here on the index says a page is long: it should be split. */
export const PAGE_LONG = 6_000;
/** Unchanged and unchecked for this long, the index says a page is old. */
export const PAGE_OLD_MS = 30 * 24 * 60 * 60_000;
export const PAGES_MAX = 100;
/** All pages together. */
export const WIKI_MAX = 400_000;
/** What is kept of earlier versions, all together and of one page. */
export const HISTORY_MAX = 200_000;
export const VERSIONS_MAX = 30;
/** How many pages one call reads. */
export const READ_MAX = 12;
/** How many texts one call looks for, and how many lines it gives of each. */
export const FIND_MAX = 6;
export const FOUND_MAX = 12;
const SOURCES_MAX = 8;

/** The files kept whole beside the pages: they have a history too. */
export const FILE_KEYS = ["mission", "rules", "crew"] as const;
export type FileKey = (typeof FILE_KEYS)[number];
export const isFile = (name: string): name is FileKey => (FILE_KEYS as readonly string[]).includes(name);

/** Who wrote: `before`, whoever did before there were pages or with an older version of the plugin. */
export const PageBy = obj({ kind: oneOf("captain", "person", "server", "before"), person: union([PersonId, nul()]) });
export type PageBy = Static<typeof PageBy>;

export const PageAct = oneOf("made", "changed", "renamed", "deleted", "restored");
export type PageAct = Static<typeof PageAct>;

const VERSION = {
	/** Never given twice in one logbook, also across a page deleted and made again. */
	rev: int(),
	at: int(),
	by: PageBy,
	act: PageAct,
	name: str(),
	/** What it is about, and when to read it, in the writer's words; empty: none given. */
	about: str(),
	when: str(),
	text: str(),
	/** Where what neither the captain nor its owner wrote came from. */
	sources: arr(str()),
};

/** A page, or a file, as it was after one change. */
export const PageVersion = obj(VERSION);
export type PageVersion = Static<typeof PageVersion>;

/** A page: `key` stays when it is renamed. */
export const Page = obj({ key: str(), ...VERSION, pinned: bool() });
export type Page = Static<typeof Page>;

export const StoredPage = obj({ key: str(), ...VERSION, checked: int(), pinned: bool() });
export type StoredPage = Static<typeof StoredPage>;

/** All the server keeps of a captain's pages. */
export const Wiki = obj({
	/** The next version's number. */
	next: int(),
	pages: arr(StoredPage),
	/** Earlier versions, oldest first; a deleted page's last one too. */
	past: arr(obj({ key: str(), ...VERSION })),
	/** Who last changed each file, once it was changed. */
	files: arr(obj({ key: str(), rev: int(), at: int(), by: PageBy, act: PageAct })),
	/** The version of each file the collie knows: the last it read or wrote. */
	known: arr(obj({ key: str(), rev: int() })),
	/** The pages the captain read or wrote last, newest first, by key. */
	used: arr(str()),
	/** What the notes of the book are now, by hash, and were before the last change; `null`: no page was kept yet. */
	notes: union([obj({ now: str(), was: str() }), nul()]),
});
export type Wiki = Static<typeof Wiki>;

/** A page as the index lists it, without its text. */
export const PageLine = obj({
	key: str(),
	name: str(),
	/** The writer's words; where there are none, the start of the text, unless it came from elsewhere. */
	about: str(),
	when: str(),
	described: bool(),
	chars: int(),
	rev: int(),
	/** 0: from before there were pages. */
	at: int(),
	checked: int(),
	by: PageBy,
	sources: arr(str()),
	/** Another page that says much of the same. */
	like: union([str(), nul()]),
	/** Asked to come whole with every request. */
	pinned: bool(),
	/** The text of a pinned page that may come: `null` for any other, one too long, or one with others' words. */
	text: union([str(), nul()]),
});
export type PageLine = Static<typeof PageLine>;

export const WikiIndex = obj({
	pages: arr(PageLine),
	/** Deleted ones that can be brought back. */
	gone: arr(obj({ key: str(), name: str(), rev: int(), at: int(), by: PageBy })),
	/** The version each file is at, for those that changed since there are pages. */
	files: arr(obj({ key: str(), rev: int() })),
	/** The names of the pages the captain used last. */
	used: arr(str()),
});
export type WikiIndex = Static<typeof WikiIndex>;

export const PageName = str({ min: 1, max: 100 });
const Line = str({ max: 300 });
const Rev = opt(int({ min: 0 }));
const PageText = str({ max: PAGE_MAX });
const Sources = { source: opt(str({ min: 1, max: 200 })) };

/** The whole text of a page: a new one, or one read before (`rev`). */
export const PUT = { page: PageName, text: PageText, about: opt(Line), when: opt(Line), rev: Rev, ...Sources };
/** A change of a part of a page. */
export const EDIT = {
	page: PageName,
	rev: Rev,
	edits: opt(arr(obj({ old: str({ min: 1, max: PAGE_MAX }), new: PageText }), { min: 1, max: 50 })),
	append: opt(str({ min: 1, max: PAGE_MAX })),
	rename: opt(PageName),
	about: opt(Line),
	when: opt(Line),
	/** Read again and still true. */
	checked: opt(bool()),
	/** Whether it comes whole with every request, while there is room. */
	pin: opt(bool()),
	...Sources,
};
export const DROP = { page: PageName, rev: Rev };

export const PutPage = obj(PUT);
export type PutPage = Static<typeof PutPage>;
export const EditPage = obj(EDIT);
export type EditPage = Static<typeof EditPage>;
export const DropPage = obj(DROP);
export type DropPage = Static<typeof DropPage>;

/** `changed`: nothing was written, for the page isn't the one that was read; `now` as it is, `null` when it is gone. */
export const PageSaved = union([
	obj({ kind: oneOf("saved"), page: union([Page, nul()]), note: opt(str()) }),
	obj({ kind: oneOf("changed"), now: union([Page, nul()]) }),
]);
export type PageSaved = Static<typeof PageSaved>;

/** A line of a page: which, counted from 1, and when the page was last changed. */
export const FoundLine = obj({
	page: str(),
	line: int(),
	text: str(),
	/** The day of its last change; none: from before there were pages. */
	changed: opt(str()),
	/** Where the page's text came from that neither the captain nor its owner wrote. */
	sources: opt(arr(str())),
});
export type FoundLine = Static<typeof FoundLine>;
/** Where `text` is, best first; `more`: lines there was no room for. */
export const TextFound = obj({ text: str(), lines: arr(FoundLine), more: int() });
export type TextFound = Static<typeof TextFound>;
export const FindTexts = obj({ texts: arr(str({ min: 1, max: 200 }), { min: 1, max: FIND_MAX }) });
export type FindTexts = Static<typeof FindTexts>;

export const PagesRead = obj({ pages: arr(Page), missing: arr(str()) });
export type PagesRead = Static<typeof PagesRead>;

export const sourcesWith = (sources: readonly string[], source: string | undefined): string[] =>
	source === undefined ? [...sources] : [...new Set([...sources, source])].slice(-SOURCES_MAX);
