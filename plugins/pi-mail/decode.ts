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

export function startOf(raw: Buffer, encoding: string, charset: string, html: boolean): string {
	let decoder: TextDecoder;
	try {
		decoder = new TextDecoder(charset === "" ? "utf-8" : charset);
	} catch {
		decoder = new TextDecoder("utf-8");
	}
	const text = decoder.decode(bytesOf(raw, encoding)).replace(/\ufffd+$/, "");
	return line(html ? wordsOf(text) : text, 200);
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
