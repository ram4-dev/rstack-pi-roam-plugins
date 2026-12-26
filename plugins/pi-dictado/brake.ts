// What of the cleanup's proposal is taken. The model says which words it would delete; this only lets go of those that
// can't change what the person meant, and leaves the rest of the text exactly as it was heard. When in doubt it stays:
// an "eh" left in costs nothing, and "use npm" for "use pnpm, not npm" costs a day.
//
// So a correction said out loud ("the inbox one, no, sorry, the balancer one") stays whole: taking it apart needs
// deleting a "no" and a name said once.
import { bare, isWord, lowered, type Token, tokensOf } from "./words.ts";

export type Cleaned = {
	readonly text: string;
	/** What was taken out, in the person's words, in order; each once. */
	readonly removed: readonly string[];
};

const words = (list: string): ReadonlySet<string> => new Set(list.split(" "));

/** Sounds that say nothing. Not "mm" nor "em", which are units too. */
const SOUNDS = words("eh ehh ehm emm mmm hmm ah");
/** Said while thinking, longest first. No noun and no negation: "nada" and "tipo" say something too often. */
const PHRASES: readonly (readonly string[])[] = [
	["o", "sea"],
	["a", "ver"],
	["digamos"],
	["bueno"],
	["viste"],
	["este"],
];
const NEGATIONS = words(
	"no ni nunca jamas tampoco sin nada nadie ningun ninguna ninguno ningunos ningunas excepto salvo menos not never without",
);
const NUMBERS = words(
	"cero un uno una dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veintiuno veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve treinta cuarenta cincuenta sesenta setenta ochenta noventa cien ciento doscientos trescientos cuatrocientos quinientos seiscientos setecientos ochocientos novecientos mil millon millones medio media primer primero segundo tercero",
);
/** Repeating one of these is a slip: "de, de", "que el, que el". */
const LINKS = words("de del a al en con por para que si cuando porque como donde y o e u desde hasta sobre entre");
const ARTICLES = words("el la los las lo se me te le nos les su mi tu");
const POINTERS = words("ese esa eso esos esas aquel aquella aquellos aquellas esta estos estas esto");
const PAUSES = words(", ; : …");
const STOPS = words(". ? ! …");
const OPENERS = words('¿ ¡ " « “ (');

type Part = Token & { readonly word: string; readonly proposed: boolean };

/**
 * `raw` without what `actions` (one per token, `Keep` or a deletion) proposes and is safe to lose. An answer that isn't
 * of this text changes nothing.
 */
export function braked(raw: string, actions: readonly string[]): Cleaned {
	const tokens = tokensOf(raw);
	if (tokens.length !== actions.length) return { text: raw, removed: [] };
	const parts = tokens.map((token, at) => ({ ...token, word: bare(token.text), proposed: actions[at] !== "Keep" }));
	const gone = new Set<number>();
	const removed: string[] = [];
	const take = (from: number, to: number, upTo = to) => {
		for (let at = from; at < upTo; at++) gone.add(at);
		const said = lowered(raw.slice(parts[from]!.start, parts[to - 1]!.end));
		if (!removed.includes(said)) removed.push(said);
	};
	// Sounds first: what is left between them is then next to its pause.
	for (let at = 0; at < parts.length; at++) if (parts[at]!.proposed && isSound(parts, at, gone)) take(at, at + 1);
	for (let at = 0; at < parts.length; at++) {
		if (!parts[at]!.proposed || gone.has(at)) continue;
		const phrase = phraseAt(parts, at, gone);
		if (phrase > 0) {
			take(at, at + phrase);
			at += phrase - 1;
			continue;
		}
		const repeated = repeatAt(parts, at, gone);
		if (repeated === undefined) continue;
		take(at, repeated.end, repeated.again);
		at = repeated.again - 1;
	}
	return gone.size === 0 ? { text: raw, removed: [] } : { text: rendered(raw, parts, gone), removed };
}

/** The nearest token before or after `at` that stays. */
function near(_parts: readonly Part[], at: number, step: 1 | -1, gone: ReadonlySet<number>): number {
	let next = at + step;
	while (gone.has(next)) next += step;
	return next;
}
/** Whether a sentence starts after `before`, as far as what stays tells. */
const startsHere = (parts: readonly Part[], before: number, gone: ReadonlySet<number>): boolean =>
	before < 0 ||
	STOPS.has(parts[before]!.text) ||
	(OPENERS.has(parts[before]!.text) && startsHere(parts, before - 1, gone)) ||
	// The pause of a filler that was all there was.
	(PAUSES.has(parts[before]!.text) && gone.has(before - 1) && startsHere(parts, near(parts, before, -1, gone), gone));

/** Whether `from` to `to` has a pause, or the sentence's edge, on both sides, and isn't all the sentence says. */
function apart(parts: readonly Part[], from: number, to: number, gone: ReadonlySet<number>): boolean {
	const before = near(parts, from, -1, gone);
	const after = near(parts, to - 1, 1, gone);
	const first = startsHere(parts, before, gone);
	const last = after >= parts.length || STOPS.has(parts[after]!.text);
	if (first && last) return false;
	return (first || PAUSES.has(parts[before]!.text)) && (last || PAUSES.has(parts[after]!.text));
}

/** The words of the piece between pauses that ends before `at` (`step` -1) or begins after it. */
function piece(parts: readonly Part[], at: number, step: 1 | -1, gone: ReadonlySet<number>): string[] {
	const found: string[] = [];
	let next = near(parts, at, step, gone);
	if (PAUSES.has(parts[next]?.text ?? "")) next = near(parts, next, step, gone);
	while (parts[next] !== undefined && !PAUSES.has(parts[next]!.text) && !STOPS.has(parts[next]!.text)) {
		if (isWord(parts[next]!.text)) found.push(parts[next]!.word);
		next = near(parts, next, step, gone);
	}
	return step === 1 ? found : found.reverse();
}

function isSound(parts: readonly Part[], at: number, gone: ReadonlySet<number>): boolean {
	const { text, word } = parts[at]!;
	return SOUNDS.has(word) && !/^\p{Lu}{2,}$/u.test(text) && apart(parts, at, at + 1, gone);
}

/** How many tokens a phrase said while thinking takes at `at`; 0: none there, or it says something. */
function phraseAt(parts: readonly Part[], at: number, gone: ReadonlySet<number>): number {
	const phrase = PHRASES.find((each) =>
		each.every((word, i) => parts[at + i]?.word === word && parts[at + i]!.proposed),
	);
	if (phrase === undefined || !apart(parts, at, at + phrase.length, gone)) return 0;
	const before = piece(parts, at, -1, gone);
	const after = piece(parts, at + phrase.length - 1, 1, gone);
	const first = startsHere(parts, near(parts, at, -1, gone), gone);
	// "Son malo, bueno, regular" is a list.
	if (!first && (after.length === 1 || before.length === 1)) return 0;
	const next = after[0] ?? "";
	const last = before.at(-1) ?? "";
	switch (phrase[0]) {
		case "o":
			// Further on it may be putting right what came before.
			return !first || isCount(next) || NEGATIONS.has(next) ? 0 : 2;
		case "bueno":
			return first ? 1 : 0;
		case "viste":
			return first ? 0 : 1;
		case "este":
			return first ||
				NEGATIONS.has(next) ||
				LINKS.has(next) ||
				POINTERS.has(last) ||
				POINTERS.has(next) ||
				after.length === 0
				? 0
				: 1;
		default:
			return phrase.length;
	}
}

/**
 * Where words said twice in a row end (`end`) and are said `again`: only where the first time was left unfinished, which
 * its first word tells, or its place at the start.
 */
function repeatAt(parts: readonly Part[], at: number, gone: ReadonlySet<number>) {
	const { word } = parts[at]!;
	const first = startsHere(parts, near(parts, at, -1, gone), gone);
	const small = isSmall(word);
	if (!isWord(parts[at]!.text) || !(first || small)) return undefined;
	const said: number[] = [];
	for (let end = at; end < parts.length && said.length < 6 && !gone.has(end); end++) {
		const { text, word: here, proposed } = parts[end]!;
		if (!proposed || !isWord(text) || isCount(here) || NEGATIONS.has(here)) break;
		said.push(end);
	}
	for (let length = said.length; length > 0; length--) {
		// Further on, a whole thing said twice may be two clauses, "run the build, the build fails": it has to break off.
		if (!first && !isSmall(parts[said[length - 1]!]!.word)) continue;
		// "Muy, muy lento", "ya, ya lo vi": one word twice is how people insist.
		if (length === 1 && !small) continue;
		const end = said[length - 1]! + 1;
		let again = near(parts, end - 1, 1, gone);
		const between = parts[again]?.text ?? "";
		if (between === "," || between === "…" || (between === "." && first)) again = near(parts, again, 1, gone);
		const same = said
			.slice(0, length)
			.every((from, i) => parts[again + i]?.word === parts[from]!.word && !gone.has(again + i));
		if (!same) continue;
		const after = parts[again + length];
		// Said again and closed there, it was meant: "rojo, rojo, verde".
		if (after === undefined || !isWord(after.text)) continue;
		return { end, again };
	}
	return undefined;
}

const isSmall = (word: string): boolean => LINKS.has(word) || ARTICLES.has(word);
const isCount = (word: string | undefined): boolean => word !== undefined && (/\p{N}/u.test(word) || NUMBERS.has(word));

/** The text without `gone`, its commas put right around each gap and its sentences still starting with a capital. */
function rendered(raw: string, parts: readonly Part[], gone: ReadonlySet<number>): string {
	const kept = parts.map((_, at) => !gone.has(at));
	for (const at of gone) {
		const before = near(parts, at, -1, gone);
		const after = near(parts, at, 1, gone);
		const opens = startsHere(parts, before, gone);
		if (after < parts.length && parts[after]!.text === "," && (opens || PAUSES.has(parts[before]?.text ?? ""))) {
			kept[after] = false;
		} else if (before >= 0 && parts[before]!.text === "," && (after >= parts.length || STOPS.has(parts[after]!.text)))
			kept[before] = false;
	}
	let text = "";
	let from = 0;
	let capital = false;
	for (const [at, { start, end, text: token }] of parts.entries()) {
		const gap = raw.slice(from, start);
		from = end;
		if (!kept[at]) {
			if (startsHere(parts, at - 1, gone) && /^\p{Lu}/u.test(token)) capital = true;
			// The gap before what goes is the one that stays.
			if (kept[at - 1] ?? true) text += gap;
			continue;
		}
		const joined = kept[at - 1] ?? true;
		if (joined) text += gap;
		else if (/^[,.;:?!…)]/u.test(token)) text = text.trimEnd();
		else if (/[^\s¿¡"«“(]$/u.test(text)) text += " ";
		text += capital && isWord(token) ? token[0]!.toUpperCase() + token.slice(1) : token;
		if (isWord(token)) capital = false;
	}
	return (text + raw.slice(from)).trim();
}
