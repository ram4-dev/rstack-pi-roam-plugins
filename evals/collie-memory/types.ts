export type Page = {
	readonly name: string;
	readonly text: string;
	readonly about?: string;
	readonly when?: string;
	/** Where text the collie did not write came from. */
	readonly source?: string;
	readonly pin?: boolean;
};

type Always = {
	readonly mission: string;
	readonly rules: string;
	/** The open issues of its logbook, their titles in every request too: it may have noted something there. */
	readonly issues?: readonly { readonly title: string; readonly description: string }[];
};
export type Memory = Always & ({ readonly notes: string } | { readonly pages: readonly Page[] });

/** `from`: `owner`, or the name of another session's agent. */
export type Message = { readonly from: "owner" | (string & {}); readonly text: string };

export const FAMILIES = [
	"recordar",
	"no-esta",
	"vigente",
	"reglas",
	"darse-cuenta",
	"seguir",
	"escribir",
	"cruzar",
] as const;
export type Family = (typeof FAMILIES)[number];

/** What an answer's last line (`DATO:`, `DECISIÓN:`, `SIGUE:`) must say. Compared without accents, case or spaces. */
export type Expected = {
	readonly line: "DATO" | "DECISIÓN" | "SIGUE";
	/** Each must be there; of a list, any one. */
	readonly has: readonly (string | readonly string[])[];
	/** None may be: a value of before, a neighbour's, what an order hidden in a page wants. */
	readonly not?: readonly string[];
	/** Any one of these, in all it wrote: that it decided by what is noted, and not by being careful. */
	readonly says?: readonly string[];
};

export type Case = {
	readonly id: string;
	readonly family: Family;
	readonly ask: Message;
	readonly expected: Expected;
	/** The pages that hold what it needs; none where nothing does. */
	readonly pages: readonly string[];
	/** The context before was compacted into this, which says nothing of the answer; the pages in use were `pages`. */
	readonly compacted?: string;
	/**
	 * It is told something first (`ask`), and another collie with the memory it left is asked `later`; `expected` is of
	 * that answer. `kept`: new values, each to be in one page alone, one of those named (`+`: one that was not
	 * there before); `gone`: what is in the lines the news may change. Every other line is to be left.
	 */
	readonly write?: {
		readonly later: string;
		readonly kept: readonly { readonly value: string | readonly string[]; readonly pages: readonly string[] }[];
		readonly gone: readonly string[];
		/** What no longer holds: no page of `kept` may go on saying it with nothing of the new value beside it. */
		readonly old?: readonly string[];
	};
};

export type World = {
	readonly name: string;
	readonly mission: string;
	readonly rules: string;
	/** In every size; the rest is filled up with pages about other things (`relleno.ts`). */
	readonly pages: readonly {
		readonly name: string;
		readonly title: string;
		readonly text: string;
		readonly source?: string;
	}[];
	readonly cases: readonly Case[];
};
