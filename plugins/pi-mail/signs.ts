// Whether a person wrote a mail or a program sent it, and whether it was for the person or only for them to know. By
// what the mail itself says, never by its words. Of what says nothing, `sender.ts` tells who seems a person.

import { gotAt, sameAddress } from "./addresses.ts";
import type { Person } from "./index-db.ts";
import { TRACES, tracesIn } from "./sender.ts";

/** Asked of the server with each mail: it is only looked at, and stays not read. */
export const SIGNS = [
	...["list-id", "list-unsubscribe", "auto-submitted", "precedence", "reply-to", ...TRACES],
	...["authentication-results", "in-reply-to", "references"],
];

/** `machine`: it says that nobody wrote it; `list`: it went to many. */
export const SORTS = ["machine", "list", "plain"] as const;
export type Signs = {
	readonly sort: (typeof SORTS)[number];
	/** Who an answer goes to, if it isn't who it is from. */
	readonly reply: string;
	/** How it was sent (`sender.ts`); left out: it wasn't asked. */
	readonly traces?: number;
	/** Google, as it got it, proved that it is from who it says. Only of an account of Gmail: there nobody else can say so. */
	readonly proved?: boolean;
	/** It answers another mail, and may have it in its own words. */
	readonly answers?: boolean;
};
/** By the first of them, which is the last that was put: the ones under it came with the mail. */
function isProved(head: string, from: string): boolean {
	const [, first = ""] = /^authentication-results:(.*)$/im.exec(head) ?? [];
	// What is quoted or in brackets is the sender's own to write, as the name before the «@».
	let said = first.replace(/"(?:\\.|[^"\\])*"/g, "");
	for (let before = ""; before !== said; ) {
		before = said;
		said = said.replace(/\([^()]*\)/g, " ");
	}
	if (/["()]/.test(said)) return false;
	const [by, ...all] = said.split(";").map((part) => part.trim().toLowerCase());
	const results = all.filter((part) => /^dmarc\s*=/.test(part));
	const [, of = ""] = /^dmarc=pass(?:\s[^=]*)?\sheader\.from=([\w.-]+)$/.exec(results[0] ?? "") ?? [];
	const domain = from.split("@").at(-1)!.toLowerCase();
	const same = of !== "" && (domain === of || domain.endsWith(`.${of}`));
	return by === "mx.google.com" && results.length === 1 && same;
}
/** Who it is by: the person themselves (`own`), or as `SORTS`, where `person` is what is left. */
export type By = "machine" | "list" | "person" | "own";

const NOBODY =
	/^(?:.*[-_.+])?(?:(?:no|not|dont|don-t|never)[-_.]?reply|do[-_.]?not[-_.]?(?:reply|respond)|n[ao]o?[-_.]?respond[ae]r?|mailer[-_.]?daemon|postmaster)(?:[-_.+].*)?@/i;
export const isNobody = (address: string): boolean => NOBODY.test(address);

/** `head`: its headers, each in one line. */
export function signsIn(head: string, from: string, msgid = ""): Signs {
	const value = (name: string) => new RegExp(`^${name}:[ \\t]*(.*)$`, "im").exec(head)?.[1]?.trim() ?? "";
	const auto = value("auto-submitted").toLowerCase();
	const precedence = value("precedence").toLowerCase();
	const [reply = ""] = value("reply-to").match(/[^\s<>,;"]+@[^\s<>,;"]+/g) ?? [];
	return {
		sort:
			(auto !== "" && !/^no\b/.test(auto)) || /^(bulk|junk|auto_reply)\b/.test(precedence)
				? "machine"
				: value("list-id") !== "" || value("list-unsubscribe") !== "" || precedence.startsWith("list")
					? "list"
					: "plain",
		reply: sameAddress(reply, from) ? "" : reply.slice(0, 320).toLowerCase(),
		traces: tracesIn(head, msgid, from),
		proved: isProved(head, from),
		answers: value("in-reply-to") !== "" || value("references") !== "",
	};
}

/** `own`: the person's addresses in that account. `who`: whom to answer, and to know by; `form`: a site's form sent it. */
export function judged(
	{ sort, reply }: Signs,
	from: string,
	[to, cc]: readonly [readonly Person[], readonly Person[]],
	own: readonly string[],
): { readonly by: By; readonly copied: boolean; readonly who: string; readonly form: boolean } {
	const isOwn = (address: string) => own.some((each) => sameAddress(each, address));
	// A form of a site writes from «no-reply», or from the person's own address, and says who to answer: they wrote it.
	const behind = reply !== "" && !isNobody(reply) && !isOwn(reply);
	const by =
		sort === "machine"
			? "machine"
			: isOwn(from) && !behind
				? "own"
				: isNobody(from) && !behind
					? "machine"
					: sort === "list"
						? "list"
						: "person";
	const [direct, copy] = [to, cc].map((all) => all.map(({ address }) => address)) as [string[], string[]];
	// Named in neither (an alias nobody wrote down, a hidden copy): in doubt, for them.
	const copied = direct.some(isOwn)
		? false
		: copy.some(isOwn) || (gotAt(direct, own) === "" && gotAt(copy, own) !== "");
	const form = by === "person" && behind && (isOwn(from) || isNobody(from));
	return { by, copied, who: form ? reply : from, form };
}
