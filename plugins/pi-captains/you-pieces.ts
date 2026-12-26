// The pieces a collie shows its owner in their own chat ("You"): plain data of a closed list of kinds, never markup nor
// code. A model wrote them, maybe after reading a stranger's text, so all of it is read here, by the server before it
// keeps one; what doesn't fit is said back in words the model can act on. Also what each piece is to its owner, and in
// which order they look at them. Pure: the page reads pieces with the same functions.

import type { Exchange, Piece, PieceRow } from "./you-contract.ts";

export const KINDS = [
	"text",
	"job",
	"decision",
	"question",
	"choice",
	"trouble",
	"compare",
	"images",
	"video",
	"audio",
	"number",
	"try",
] as const;
export type Kind = (typeof KINDS)[number];
export const STAGES = ["idea", "doing", "testing", "ready", "live", "stuck"] as const;

/** What was said of no piece in particular: an `about` of its own, so no piece may be called so. */
export const CHAT = "chat";

/** The most visible characters of each text. */
export const LIMITS = {
	id: 40,
	title: 60,
	text: 160,
	/** An audio's, to be said aloud. */
	spoken: 400,
	short: 24,
	button: 24,
	label: 40,
	value: 16,
	/** Under a number's bar. */
	tick: 12,
	session: 200,
	report: 300,
	path: 1_000,
	/** A collie's plain answer, kept where it showed none. */
	plain: 600,
} as const;
/** Beyond it a number can't be told from its neighbors in a double. */
const LARGEST = 1e15;

const NEEDED = "needed";
const MAY = "may";
type Takes = {
	readonly stage?: typeof NEEDED;
	/** How many, at least and at most. */
	readonly files?: readonly [number, number];
	readonly actions?: readonly [number, number];
	readonly series?: readonly [number, number];
	readonly value?: typeof NEEDED | typeof MAY;
	readonly url?: typeof NEEDED;
	readonly pick?: typeof MAY;
	readonly spends?: typeof MAY;
};
/** One image at most: of what is asked, tried or told. */
const ONE_IMAGE = [0, 1] as const;
/** What each kind has besides what they all may: a title, a text, a short name, a session and a report. */
const TAKES: { readonly [kind in Kind]: Takes } = {
	text: { files: ONE_IMAGE },
	job: { stage: NEEDED },
	decision: { files: ONE_IMAGE, actions: [2, 3], spends: MAY },
	question: { files: ONE_IMAGE, actions: [2, 3] },
	choice: { files: [2, 4], pick: MAY },
	trouble: { files: ONE_IMAGE, value: MAY },
	compare: { files: [2, 2] },
	images: { files: [1, 6] },
	video: { files: [1, 1] },
	audio: {},
	number: { value: NEEDED, series: [2, 8] },
	try: { files: ONE_IMAGE, url: NEEDED, actions: [1, 1] },
};
const OWN = ["stage", "files", "actions", "series", "value", "url", "pick", "spends"] as const;

const ID = /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u;
const BREAK = /[\n\v\f\r\u0085\u2028\u2029]/;
/** Controls, and the marks that reorder or hide text. The one that joins an emoji's parts stays. */
const HIDDEN = /[\p{Cc}\p{Cs}\u00ad\u061c\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu;
/** An address of any scheme, of mail or of a machine, or one a reader would open. */
const ADDRESS =
	/[a-z][a-z0-9+.-]*:\/\/|\bwww\.|\b(?:mailto|javascript):|\S@\S+\.\S|\b\d{1,3}(?:\.\d{1,3}){3}\b|\b[\w-]+\.[a-z]{2,}\/\S/i;
/** A path from a root or a home, one of Windows, or one to a file. "24/7" and "y/o" are none. */
const PATH =
	/(?:^|[\s"'`(«“:=])(?:~|\.{1,2})?\/[\p{L}\p{N}_.-]|(?:^|\s)[a-z]:\\|\\\\\S|[\p{L}\p{N}_-]\/[\p{L}\p{N}_./-]*\.[a-z]\w{0,7}\b/iu;

const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** `text` cut to `most` characters as a reader counts them: an emoji of several parts is one. */
export function cut(text: string, most: number): string {
	const all = Array.from(letters.segment(text), ({ segment }) => segment);
	return all.length <= most ? text : `${all.slice(0, most - 1).join("")}…`;
}
/** Of many code units each, a character may hold a whole text of marks: so many are none's. */
const UNITS = 12;

type Bag = { readonly [key: string]: unknown };
const isBag = (value: unknown): value is Bag => typeof value === "object" && value !== null && !Array.isArray(value);
/** Models fill in what they leave out: that is nothing given. */
const isGiven = (value: unknown) =>
	value !== undefined && value !== null && value !== "" && !(Array.isArray(value) && value.length === 0);

/** What was given, read: the piece and what it answers, if it does; or all that is wrong with it. */
export type Read =
	| { readonly piece: Piece; readonly about: string | undefined }
	| { readonly wrong: readonly string[] };

export function readPiece(given: unknown): Read {
	const args = isBag(given) ? given : {};
	const wrong: string[] = [];
	/** One line of plain words; `undefined`: none given. */
	const line = (name: string, value: unknown, most: number): string | undefined => {
		if (!isGiven(value)) return undefined;
		if (typeof value !== "string") {
			wrong.push(`${name}: a text`);
			return undefined;
		}
		const trimmed = value.trim();
		if (BREAK.test(trimmed)) wrong.push(`${name}: one line, with no line breaks`);
		// Measured before anything else reads it.
		if (trimmed.length > most * UNITS) {
			wrong.push(`${name}: at most ${most} characters`);
			return undefined;
		}
		const text = trimmed.replace(/\s/g, " ").replace(HIDDEN, "").replace(/ +/g, " ").trim();
		const long = Array.from(letters.segment(text)).length;
		if (long > most) wrong.push(`${name}: at most ${most} characters, not ${long}`);
		return text === "" ? undefined : text;
	};
	/** The same, that a person reads. */
	const words = (name: string, value: unknown, most: number): string | undefined => {
		const text = line(name, value, most);
		if (text !== undefined && (ADDRESS.test(text) || PATH.test(text)))
			wrong.push(`${name}: no addresses or paths; say it in words, and put where the detail is in report`);
		return text;
	};
	const needed = <T>(name: string, value: T | undefined): T | undefined => {
		if (value === undefined && !wrong.some((each) => each.startsWith(`${name}:`))) wrong.push(`${name}: missing`);
		return value;
	};
	const list = (name: string, [least, most]: readonly [number, number]): readonly unknown[] => {
		const all = Array.isArray(args[name]) ? args[name] : [];
		if (all.length < least || all.length > most)
			wrong.push(`${name}: ${least === most ? least : `${least} to ${most}`}, not ${all.length}`);
		return all.slice(0, most);
	};
	const alone = (name: string, all: readonly (string | undefined)[]) => {
		if (new Set(all).size < all.length) wrong.push(`${name}: each a different one`);
	};

	const kind = KINDS.find((each) => each === args.kind);
	if (kind === undefined) return { wrong: [`kind: one of ${KINDS.join(", ")}`] };
	const id = needed("id", line("id", args.id, LIMITS.id));
	if (id !== undefined && (!ID.test(id) || id === CHAT))
		wrong.push(`id: letters, digits, dots and dashes, as in "new-logo", and not "${CHAT}"`);
	const takes = TAKES[kind];
	for (const name of OWN)
		if (takes[name] === undefined && isGiven(args[name]) && args[name] !== false)
			wrong.push(`${name}: a ${kind} has none`);

	const title = words("title", args.title, LIMITS.title);
	if (kind !== "text") needed("title", title);
	const text = words("text", args.text, kind === "audio" ? LIMITS.spoken : LIMITS.text);
	if (kind === "text" || kind === "audio") needed("text", text);
	const piece: { -readonly [name in keyof Piece]: Piece[name] } = { id: id ?? "", kind };
	const put = <N extends keyof Piece>(name: N, value: Piece[N]) => {
		if (value !== undefined) piece[name] = value;
	};
	put("title", title);
	put("text", text);
	put("short", words("short", args.short, LIMITS.short));
	put("session", line("session", args.session, LIMITS.session));
	put("report", line("report", args.report, LIMITS.report));
	if (takes.stage !== undefined) {
		const stage = STAGES.find((each) => each === args.stage);
		if (stage === undefined) wrong.push(`stage: one of ${STAGES.join(", ")}`);
		put("stage", stage);
	}
	if (takes.files !== undefined) {
		const files = list("files", takes.files).map((each, at) => {
			const file = isBag(each) ? each : {};
			const path = needed(`files ${at + 1} path`, line(`files ${at + 1} path`, file.path, LIMITS.path));
			if (path?.includes("://")) wrong.push(`files ${at + 1} path: a file on your machine, not an address`);
			const label = words(`files ${at + 1} label`, file.label, LIMITS.label);
			// What its owner picks it by.
			if (kind === "choice") needed(`files ${at + 1} label`, label);
			return { path: path ?? "", ...(label === undefined ? {} : { label }) };
		});
		if (kind === "choice")
			alone(
				"files label",
				files.map(({ label }) => label),
			);
		if (files.length > 0) put("files", files);
	}
	if (takes.actions !== undefined) {
		const actions = list("actions", takes.actions).map(
			(each, at) => needed(`actions ${at + 1}`, words(`actions ${at + 1}`, each, LIMITS.button)) ?? "",
		);
		alone("actions", actions);
		put("actions", actions);
	}
	if (takes.value !== undefined) {
		const value = words("value", typeof args.value === "number" ? String(args.value) : args.value, LIMITS.value);
		if (takes.value === NEEDED) needed("value", value);
		put("value", value);
	}
	if (takes.series !== undefined)
		put(
			"series",
			list("series", takes.series).map((each, at) => {
				const bar = isBag(each) ? each : {};
				const value = typeof bar.value === "number" && Math.abs(bar.value) <= LARGEST ? bar.value : undefined;
				if (value === undefined) wrong.push(`series ${at + 1} value: a number`);
				const label = needed(`series ${at + 1} label`, words(`series ${at + 1} label`, bar.label, LIMITS.tick));
				return { label: label ?? "", value: value ?? 0 };
			}),
		);
	if (takes.url !== undefined) {
		const url = needed("url", line("url", args.url, LIMITS.path));
		if (url !== undefined && !isOpen(url)) wrong.push("url: an https address, with no user or password in it");
		put("url", url);
	}
	if (takes.pick !== undefined && isGiven(args.pick)) {
		const last = piece.files?.length ?? 0;
		if (Number.isInteger(args.pick) && Number(args.pick) >= 1 && Number(args.pick) <= last)
			put("pick", Number(args.pick));
		else wrong.push(`pick: the number of one of the files, 1 to ${last}`);
	}
	if (takes.spends !== undefined && isGiven(args.spends)) {
		if (typeof args.spends !== "boolean") wrong.push("spends: true or false");
		else if (args.spends) put("spends", true);
	}
	const about = line("about", args.about, LIMITS.id);
	if (about !== undefined && kind !== "text") wrong.push("about: only a text answers");
	return wrong.length > 0 ? { wrong } : { piece, about };
}

function isOpen(address: string): boolean {
	if (!URL.canParse(address)) return false;
	const { protocol, username, password } = new URL(address);
	return protocol === "https:" && username === "" && password === "";
}

/** What its owner may answer `piece` with; none for one that asks nothing. */
export function choicesOf({ kind, actions, files }: Piece): readonly string[] {
	if (kind === "decision" || kind === "question") return actions ?? [];
	return kind === "choice" ? (files ?? []).flatMap(({ label }) => label ?? []) : [];
}

/**
 * Whether `next` is the same matter as `before`, told in other words: then an answer holds, and so does having left it
 * for later. Another title or other buttons are another question.
 */
export function isSameMatter(before: Piece, next: Piece): boolean {
	const matter = (piece: Piece) =>
		JSON.stringify([piece.kind, piece.title, piece.stage, piece.spends === true, choicesOf(piece)]);
	return matter(before) === matter(next);
}

export const GROUPS = ["waits", "trouble", "look", "state"] as const;
/** What a piece is to its owner: it waits for them, it went wrong, it is there to look at, or it says how things are. */
export type Group = (typeof GROUPS)[number];
type Told = Pick<PieceRow, "piece" | "answer">;

export function groupOf({ piece, answer }: Told): Group {
	if (choicesOf(piece).length > 0) return answer === null ? "waits" : "state";
	if (piece.kind === "trouble" || piece.stage === "stuck") return "trouble";
	return piece.kind === "job" ? "state" : "look";
}

/**
 * The order to look at them: by group, what was left for later after the rest of it. Of those that wait, decisions
 * first, and what waited longest; of the others, what was not seen yet, and the newest.
 */
export function inOrder(rows: readonly PieceRow[]): PieceRow[] {
	const placed = rows.map((row) => {
		const group = groupOf(row);
		const waits = group === "waits";
		const second = waits ? row.piece.kind !== "decision" : row.seen;
		const time = waits ? row.bornAt : -row.changedAt;
		return { row, at: [GROUPS.indexOf(group), Number(row.later), Number(second), time] };
	});
	placed.sort((a, b) => a.at.map((value, at) => value - b.at[at]!).find((each) => each !== 0) ?? 0);
	return placed.map(({ row }) => row);
}

/** All a search for words looks through. */
export const pieceWords = ({ piece, answer }: Told): string =>
	[piece.title, piece.text, piece.short, piece.value, ...choicesOf(piece), answer?.what].filter(Boolean).join(" ");
export const talkWords = ({ title, text, reply }: Pick<Exchange, "title" | "text" | "reply">): string =>
	[title, text, reply?.piece.title, reply?.piece.text].filter(Boolean).join(" ");
