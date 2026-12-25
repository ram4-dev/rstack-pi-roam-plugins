// What an answer starts as: whom it goes to, how it is called and what it quotes.

import type { Person } from "./index-db.ts";
import type { How, Mail } from "./letters-store.ts";
import { isSame, type Someone, someoneOf, unlike } from "./people.ts";
import { ownerOf } from "./sender.ts";

export type Original = {
	readonly msgid: string;
	readonly from: Person;
	readonly to: readonly Person[];
	readonly cc: readonly Person[];
	readonly replyTo: readonly Person[];
	readonly refs: readonly string[];
	readonly subject: string;
	readonly at: number;
	/** In words. */
	readonly text: string;
};
/** How the reader writes and what time it is there. */
export type Tongue = { readonly lang: "es" | "en"; readonly zone: string };

const QUOTE = 100_000;
const real = (people: readonly Person[]): Someone[] => people.flatMap((each) => someoneOf(each) ?? []);
const domain = (address: string): string => ownerOf(address.split("@").at(-1) ?? "");

/** `mine`: every address of the person's, which no answer goes to. */
export function answered(
	original: Original,
	how: Exclude<How, "new">,
	mine: readonly string[],
	tongue: Tongue,
): Pick<Mail, "to" | "cc" | "subject" | "quote" | "quoted" | "answers" | "refs" | "instead"> {
	const { msgid, refs, subject } = original;
	const quote = { head: headOf(original, how, tongue), text: original.text.slice(0, QUOTE) };
	const known = /^<[\x21-\x7e]+>$/.test(msgid) ? msgid : "";
	if (how === "forward")
		return {
			...{ to: [], cc: [], quote, quoted: true, answers: "", refs: [], instead: null },
			subject: /^\s*(fwd?|rv):/i.test(subject) ? subject : `Fwd: ${subject}`.trim(),
		};
	const [sender] = real([original.from]);
	const isMine = sender !== undefined && mine.some((each) => isSame(each, sender.address));
	const asked = isMine ? [] : unlike(real(original.replyTo));
	const others = unlike(real(original.to), mine);
	// To what the person wrote themselves, it goes on to whom that went; to themselves, if there was nobody else.
	const first = isMine ? others : asked.length > 0 ? asked : sender === undefined ? [] : [sender];
	const to = first.length > 0 ? first : sender === undefined ? [] : [sender];
	const all = how === "all" ? unlike([...to, ...others]) : to;
	const cc = how === "all" ? unlike(real(original.cc), [...mine, ...all.map(({ address }) => address)]) : [];
	const elsewhere = sender !== undefined && asked.some(({ address }) => domain(address) !== domain(sender.address));
	return {
		...{ to: all, cc, quote, quoted: true, answers: known },
		subject: /^\s*re:/i.test(subject) ? subject : `Re: ${subject}`.trim(),
		// The first and the newest say which conversation it is of.
		refs: [...refs.slice(0, 1), ...refs.slice(1).slice(-20), ...(known === "" ? [] : [known])],
		instead: elsewhere ? { asked, sender } : null,
	};
}

function headOf({ from, to, cc, subject, at }: Original, how: How, { lang, zone }: Tongue): string {
	let when: string;
	const locale = lang === "es" ? "es-AR" : "en-US";
	const style = {
		...({ day: "numeric", month: "long", year: "numeric" } as const),
		...({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const),
	};
	try {
		when = new Intl.DateTimeFormat(locale, { ...style, timeZone: zone }).format(at);
	} catch {
		when = new Intl.DateTimeFormat(locale, { ...style, timeZone: "UTC" }).format(at);
	}
	const said = (people: readonly Person[]) =>
		real(people)
			.map(({ name, address }) => (name === "" ? address : `${name} <${address}>`))
			.join(", ");
	const who = said([from]) || "?";
	if (how !== "forward") return lang === "es" ? `El ${when}, ${who} escribió:` : `On ${when}, ${who} wrote:`;
	const [title, by, date, about, whom] =
		lang === "es"
			? ["Mensaje reenviado", "De", "Fecha", "Asunto", "Para"]
			: ["Forwarded message", "From", "Date", "Subject", "To"];
	return [
		`---------- ${title} ----------`,
		...[`${by}: ${who}`, `${date}: ${when}`, `${about}: ${subject}`, `${whom}: ${said(to)}`],
		...(real(cc).length === 0 ? [] : [`Cc: ${said(cc)}`]),
	].join("\n");
}
