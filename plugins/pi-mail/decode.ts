// The first words of a mail, from the first bytes of its text part.

const bytesOf = (raw: Buffer, encoding: string): Buffer => {
	if (encoding === "base64") {
		// Cut anywhere: what is left of the last group gives the bytes it can.
		return Buffer.from(raw.toString("latin1").replace(/[^A-Za-z0-9+/]/g, ""), "base64");
	}
	if (encoding === "quoted-printable")
		return Buffer.from(
			raw
				.toString("latin1")
				.replace(/=\r?\n/g, "")
				.replace(/=([0-9A-Fa-f]{2})/g, (_all, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
				.replace(/=[0-9A-Fa-f]?$/, ""),
			"latin1",
		);
	return raw;
};
const NAMED: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const MARKS: Readonly<Record<string, string>> = {
	...{ acute: "\u0301", grave: "\u0300", circ: "\u0302", tilde: "\u0303", uml: "\u0308", cedil: "\u0327" },
};
/** `&eacute;`, `&ntilde;` and the like, and the few others mails use. */
const entity = (name: string): string => {
	const [, letter = "", mark = ""] = /^([a-z])(acute|grave|circ|tilde|uml|cedil)$/i.exec(name) ?? [];
	return letter === "" ? (NAMED[name.toLowerCase()] ?? " ") : `${letter}${MARKS[mark]}`.normalize("NFC");
};
/** Its characters written as `&…;`, read. */
export const textOf = (words: string): string =>
	words.replace(/&(?:#(\d{1,6})|#x([0-9a-f]{1,5})|(\w+));/gi, (_all, ten?: string, hex?: string, name?: string) => {
		if (name !== undefined) return entity(name);
		const point = ten === undefined ? Number.parseInt(hex!, 16) : Number(ten);
		return point > 31 && point < 0x110000 ? String.fromCodePoint(point) : " ";
	});
const wordsOf = (html: string): string =>
	textOf(
		html
			.replace(/<(head|style|script|title)\b[\s\S]*?(<\/\1>|$)/gi, " ")
			.replace(/<!--[\s\S]*?(-->|$)/g, " ")
			.replace(/<[^>]*(>|$)/g, " "),
	);

/** What makes text lie about itself: controls, direction marks, invisible spaces. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: they are what it takes out.
const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g;
/** One line of what a stranger wrote. */
export const line = (text: string, max: number): string =>
	text.replace(/\s+/g, " ").replace(UNSEEN, "").trim().slice(0, max);

function decoded(raw: Buffer, encoding: string, charset: string): string {
	let decoder: TextDecoder;
	try {
		decoder = new TextDecoder(charset === "" ? "utf-8" : charset);
	} catch {
		decoder = new TextDecoder("utf-8");
	}
	return decoder.decode(bytesOf(raw, encoding)).replace(/\ufffd+$/, "");
}
export function startOf(raw: Buffer, encoding: string, charset: string, html: boolean): string {
	const text = decoded(raw, encoding, charset);
	return line(html ? wordsOf(text) : text, 200);
}

// Of a mail, only what its sender wrote now: what it answers is somebody else's, and a signature says nothing.

const QUOTE = "\ue000";
const SIGNATURE = "\ue001";
/** Its lines, with a mark where a program says that a quote or a signature begins. */
const linesOf = (html: string): string =>
	textOf(
		html
			.replace(/[\ue000\ue001]/g, "")
			.replace(/<(head|style|script|title)\b[\s\S]*?(<\/\1>|$)/gi, " ")
			.replace(/<!--[\s\S]*?(-->|$)/g, "")
			.replace(/\s+/g, " ")
			.replace(/<blockquote\b/gi, `\n${QUOTE}\n<x`)
			.replace(
				/<\w+[^>]*\b(?:class|id|name)\s*=\s*["']?[^"'>]*(?:quote|cite|divrplyfwdmsg|appendonsend|replyforward|messageheader|original|forward|reply|history)/gi,
				(tag) => `\n${QUOTE}\n${tag}`,
			)
			.replace(/<\w+[^>]*\b(?:class|id)\s*=\s*["']?[^"'>]*signature/gi, (tag) => `\n${SIGNATURE}\n${tag}`)
			.replace(/<(?:br|\/?p|\/?div|\/?tr|\/?li|\/?h\d|hr|\/?table|\/?ul|\/?ol)\b/gi, "\n<x")
			.replace(/<[^>]*(>|$)/g, " "),
	);
/** «El lun, 3 ene, Rama escribió:», in the languages it comes in, whole or cut in lines. */
const WROTE =
	/(?:^|\s)(?:el|on|em|le|il|am|op)\b[^\n]{0,240}?\b(?:escribi[oó]|wrote|escreveu|a [eé]crit|ha scritto|schrieb|schreef)\s*:/i;
const DIVIDES =
	/^\s*(?:>|\|\s|-{2,}.{0,40}(?:original|reenviad|forwarded|encaminhad|respuesta|reply).{0,40}-*|_{8,}|-{8,}|(?:begin forwarded message|inicio del mensaje reenviado)\b)/i;
const HEADER = /^\s*\*?(?:de|from|von|da)\*?\s*:\s*\S/i;
const HEADER_MORE =
	/^\s*\*?(?:enviado(?: el)?|sent|fecha|date|data|para|to|cc|asunto|subject|assunto|gesendet|an)\*?\s*:/i;
/** Somebody's name and address, and a colon: what comes under it is theirs. */
const SAID_BY = /<[^<>\s]+@[^<>\s]+>[^\n]{0,40}:\s*$/;
const SENT_FROM = /^\s*(?:enviado desde|sent from|sent with|get outlook|obtener outlook|enviado com|enviado do)\b/i;
const BYE =
	/^\s*(?:(?:desde ya,? )?(?:muchas |muchísimas |many )?(?:gracias|thanks|thank you)|(?:un |muchos )?(?:cordial(?:es)? )?(?:saludos?|abrazos?|besos?)(?: cordiales| grandes?)?|slds|abz|atte|atentamente|cordialmente|quedo atent[oa]|(?:best|kind|warm)?\s*regards|best|cheers|sincerely)(?![\p{L}\p{N}])/iu;
const NAME = /^[\s,.!-]*(?:\p{Lu}[\p{L}.'-]*(?:\s+|$)){0,4}$/u;
/** A goodbye, with the name of whoever says it or none. */
const isBye = (each: string): boolean => {
	const [bye] = BYE.exec(each) ?? [];
	return bye !== undefined && NAME.test(each.slice(bye.length));
};
/** A line as those a signature has: short, a name, a post or a number, and no sentence. */
const SIGNS_OFF = /^\s*[\p{Lu}\p{N}+(|*_@].{0,69}$/u;
const CONTACT = /\S@\S+\.\S|\bwww\.|https?:|(?:\d[\s().-]*){7}/i;
/** With no goodbye before it: from the name or the number in the last lines, if they are such lines. */
function unsigned(lines: readonly string[]): readonly string[] {
	let cut = lines.length;
	for (let at = lines.length - 1; at >= 0; at -= 1) {
		const each = lines[at]!.trim();
		if (each === "") continue;
		const contact = CONTACT.test(each) && each.length < 90;
		if (!contact && (!SIGNS_OFF.test(each) || /[.?!…,:;]$/.test(each))) break;
		if (contact || (NAME.test(each) && /\p{L}/u.test(each))) cut = at;
	}
	const left = lines.slice(0, cut);
	return left.some((each) => each.trim() !== "") ? left : lines;
}

export type Own = {
	readonly text: string;
	/** Surely all of `text` is theirs, and written now. */
	readonly sure: boolean;
	/** What it answers, as far as it came. */
	readonly near: string;
};
/** `answers`: it says that it is an answer, or something sent on: with no quote found, nobody knows where it would begin. */
export function ownOf(raw: Buffer, encoding: string, charset: string, html: boolean, answers: boolean): Own {
	const all = decoded(raw, encoding, charset);
	const whole = (html ? linesOf(all) : all.replace(/[\ue000\ue001]/g, "")).replace(/\r/g, "");
	const lines = whole.split("\n");
	const starts: number[] = [];
	let at = 0;
	for (const [n, each] of lines.entries()) {
		const heads = HEADER.test(each) && lines.slice(n + 1, n + 6).some((next) => HEADER_MORE.test(next));
		if (each === QUOTE || DIVIDES.test(each) || SAID_BY.test(each) || heads) starts.push(at);
		at += each.length + 1;
	}
	const flat = whole.replace(/\n/g, " ");
	const wrote = WROTE.exec(flat);
	if (wrote !== null) starts.push(wrote.index);
	const quote = starts.length === 0 ? -1 : Math.min(...starts);
	const own: string[] = [];
	for (const each of (quote < 0 ? whole : whole.slice(0, quote)).split("\n")) {
		const said = own.some((before) => before.trim() !== "");
		if (each === SIGNATURE || /^--\s*$/.test(each) || SENT_FROM.test(each) || (said && isBye(each))) break;
		own.push(each);
	}
	return {
		text: line(unsigned(own).join(" "), 2_000),
		sure: quote >= 0 || !answers,
		near: quote < 0 ? "" : line(whole.slice(quote), 1_500),
	};
}

/** A file's name as it may be saved: no folder, no control, nothing that hides its ending, not too long. */
export function fileName(name: string, type: string): string {
	const last = line(name, 20_000)
		.split(/[/\\]/)
		.at(-1)!
		.replace(/[<>:"|?*]/g, "_")
		.replace(/^\.+|[. ]+$/g, "")
		.trim();
	if (last === "" || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(last))
		return type === "message/rfc822" ? "mail.eml" : "file";
	const dot = last.lastIndexOf(".");
	const end = dot > 0 && last.length - dot <= 12 ? last.slice(dot) : "";
	// By letters and not by halves of one: half an emoji can be written nowhere.
	let base = "";
	for (const letter of last.slice(0, last.length - end.length)) {
		if (base.length + letter.length > 120 - end.length) break;
		base += letter;
	}
	return `${base}${end}`.toWellFormed();
}

/** A part's name as compared: a mail may write it as an address does, and in other letters. */
export function cidOf(written: string): string {
	const plain = written.replaceAll("&amp;", "&").trim();
	try {
		return decodeURIComponent(plain).toLowerCase();
	} catch {
		return plain.toLowerCase();
	}
}
