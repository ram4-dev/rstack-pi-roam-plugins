// What may leave Pi. Not a list of what is secret, which is never whole, but of what is known to be harmless: plain words,
// and nothing else. Every figure, link, address and name of an account becomes a fixed mark, always; and a message that
// is about codes, passwords or ways into an account isn't sent at all. First it is all written in one way, and only then
// is anything decided.

export const MOST = { from: 60, subject: 120, text: 240 } as const;

const IGNORED = /[\p{Default_Ignorable_Code_Point}\p{Cf}]/gu;
/** One way of writing: no look-alikes, nothing unseen, and one space, one hyphen and one quote. */
const normal = (text: string): string =>
	text
		.normalize("NFKC")
		.replace(IGNORED, "")
		.normalize("NFKC")
		.replace(/[\p{Z}\p{Cc}]+/gu, " ")
		.replace(/\p{Pd}|\u2212/gu, "-")
		.replace(/[\u2018\u2019\u201b\u00b4`]/g, "'")
		.replace(/[\u00ab\u00bb\u201c-\u201f]/g, '"')
		.trim();
/** To look for words: small letters, with no accents. */
const flat = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const LEET: Readonly<Record<string, string>> = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s" };

/** Codes, passwords, signing in, verifying, recovering: in Spanish, in English, and in the Portuguese that comes too. */
const TOPIC = new RegExp(
	[
		String.raw`\b(?:codigos?|codes?|cod|passcodes?|claves?|contrasenas?|contrasenias?|contra es|la contra|passwords?|passwd|pass|pwd|psw|pswd|passphrases?|senhas?)\b`,
		String.raw`\b(?:pins?|otp|totp|tokens?|cvv|cvc|cvv2|2fa|mfa|captcha|nip|semilla|seed phrase|recovery phrase|one[- ]?time|un solo uso|doble factor|two[- ]factor)\b`,
		String.raw`\b(?:credencial\w*|credentials?|secret[oa]?s?|private key|api[- ]?keys?|llave privada|ssh)\b`,
		String.raw`\b(?:ingres\w*|acced\w*|accesos?|access\w*|log(?:ged|ging)?[- ]?(?:in|on)|logins?|sign(?:ed|ing)?[- ]?(?:in|on)|(?:inici\w*|cerr\w*|abr\w*) (?:la |tu |de |una )?sesion|sesion|loguea\w*|autentic\w*|authenti\w*)\b`,
		String.raw`\b(?:entr(?:a|ar|as|en|o|e|es|aste|amos|an)|enter) (?:a|al|en|to|into|the|your)? ?(?:la |el |tu |su |mi |the |your )?(?:cuenta|sistema|panel|perfil|account|system)\b`,
		String.raw`\b(?:verif\w*|valid(?:a|ar|e|ate|ation|acion|en|alo|ala)|2-step|two-step)\b`,
		String.raw`\b(?:confirm\w*|activ\w*) (?:tu|su|la|your|the) (?:cuenta|correo|mail|e-?mail|identidad|numero|telefono|account|address|identity|number|phone)\b`,
		String.raw`\b(?:recuper\w*|recover\w*|reset\w*|restabl\w*|reestabl\w*|restaur\w*|blanque\w*|desbloque\w*|unlock\w*|magic link|enlace magico)\b`,
		String.raw`\b(?:olvid\w*|forg[eo]t\w*) .{0,20}(?:clave|contrasena|password|usuario|user)`,
	].join("|"),
);
/** The longest of them, also with their letters set apart. */
const SPREAD = /contrasen|password|passcode|verificacion|verification|codigode|tuclave|claveser|claves?es/;
const KEYS = /[\u{1f511}\u{1f510}\u{1f512}\u{1f5dd}\u{1f513}]/u;
/** The small words any phrase has: many small words in a row with none of them are no phrase, but a list, as a wallet's. */
const SMALL = new Set(
	(
		"a al con de del el en es la las lo los me mi no o para pero por que se si su te tu un una y ya le les nos hay fue son " +
		"an and are as at be but by for from has have he i if in is it its not of on or our so that the they this to was we were will with you your my can do"
	).split(" "),
);
const FOREIGN = /(?!\p{Script=Latin})\p{L}/u;

/** Whether it is about a secret or a way in, or it can't be told: then none of it is sent. */
export function isPrivate(...parts: readonly string[]): boolean {
	return parts.some((part) => {
		if (KEYS.test(part)) return true;
		const text = normal(part);
		if (FOREIGN.test(text)) return true;
		const words = flat(text);
		const plain = words.replace(/[^\p{L}\p{N} -]+/gu, " ").replace(/\s+/g, " ");
		const leet = words
			.replace(/[013457@$]/g, (each) => LEET[each]!)
			.replace(/[^\p{L} -]+/gu, " ")
			.replace(/\s+/g, " ");
		if (TOPIC.test(plain) || TOPIC.test(leet) || SPREAD.test(leet.replace(/[ -]+/g, ""))) return true;
		let without = 0;
		for (const word of text.split(" ")) {
			// Numbered, it is one as well.
			if (/^[\p{N}.)-]*$/u.test(word)) continue;
			without = /^\p{Ll}{3,12},?$/u.test(word) && !SMALL.has(flat(word)) ? without + 1 : 0;
			if (without >= 8) return true;
		}
		return false;
	});
}

const LOOKED = 2_000;
const FIGURE = "#";
const LINK = "[link]";
const ADDRESS = "[address]";
const SOMEBODY = "[person]";
/** How a service says that a message names its person, or somebody else. */
const NAMED: ReadonlySet<string> = new Set(["@you", "@somebody"]);
/** Said with letters, one after another. */
const FIGURES = new Set(
	(
		"cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince veinte treinta cuarenta cincuenta " +
		"sesenta setenta ochenta noventa cien zero one two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty"
	).split(" "),
);
/** A word as they are written: small, with a capital, or all in capitals if it can be said. */
function isWord(piece: string): boolean {
	if (/^\p{Lu}?\p{Ll}*$/u.test(piece)) return piece.length <= 24;
	return /^\p{Lu}+$/u.test(piece) && piece.length <= 20 && (piece.length <= 3 || /[aeiou]/.test(flat(piece)));
}
function pieceOf(piece: string): string {
	if (piece.length > 64) return FIGURE;
	const [, before = "", core = "", after = ""] = /^([("'¿¡[\]-]*)(.*?)([)"'.,;:!?…[\]-]*)$/u.exec(piece) ?? [];
	const kept = (mark: string) => mark.replace(/[^¿¡.,;:!?()]/gu, "");
	const as = (word: string) => `${kept(before)}${word}${kept(after)}`;
	if (!/[\p{L}\p{N}]/u.test(core)) return kept(piece);
	if (NAMED.has(core)) return as(core);
	if (core.startsWith("@")) return as(SOMEBODY);
	if (/[@\\/._=:]/.test(core) && /\p{L}/u.test(core)) return as(core.includes("@") ? ADDRESS : LINK);
	const parts = core.split(/['-]/);
	if (/\p{N}/u.test(core) || parts.length > 3 || !parts.every(isWord)) return as(FIGURE);
	return as(core);
}
/** Its words, with a mark for all else: what isn't known to be harmless is never as it was. */
export function bare(text: string): string {
	const pieces = normal(text)
		.replace(
			/(?<![^\s<>()[\],;:"])[^\s<>()[\],;:"]{1,64}(?:@| +@ +| *[([{] *(?:at|arroba) *[)\]}] *| +arroba +)[^\s<>()[\],;"]{1,120}/giu,
			` ${ADDRESS} `,
		)
		.replace(/[<>{}|*~^]+/g, " ")
		.split(/\s+/)
		.map((piece) => (piece === ADDRESS ? piece : pieceOf(piece)))
		.filter((piece) => piece !== "");
	const said: string[] = [];
	for (let at = 0; at < pieces.length; ) {
		const run = (is: (word: string) => boolean) => {
			let end = at;
			while (end < pieces.length && is(flat(pieces[end]!).replace(/[.,;:!?]+$/, ""))) end += 1;
			return end - at;
		};
		const spelt = Math.max(
			run((word) => FIGURES.has(word)),
			run((word) => /^\p{L}$/u.test(word)) - 1,
		);
		if (spelt >= 3) {
			said.push(FIGURE);
			at += Math.max(
				run((word) => FIGURES.has(word)),
				run((word) => /^\p{L}$/u.test(word)),
			);
		} else said.push(pieces[at++]!);
	}
	return said
		.join(" ")
		.replace(/[^\p{Script=Latin}\s#¿¡.,;:!?()[\]'@-]/gu, "")
		.replace(/#(?:[\s.,:;()-]*(?:(?:y|e|o|and|or) )?#)+/g, FIGURE)
		.replace(/\s+/g, " ")
		.trim();
}
const cut = (text: string, most: number): string => {
	// What is over is never looked at: there is more than enough to fill what goes.
	const letters = [...bare(text.slice(0, LOOKED))];
	return letters.length <= most ? letters.join("") : `${letters.slice(0, most - 1).join("")}…`;
};
/** Of a sender's domain, only whose it is. */
function siteOf(domain: string): string {
	const parts = normal(domain).toLowerCase().split(".").filter(Boolean);
	const own = parts.slice(parts.length > 2 && /^(?:com|co|net|org|gob|gov|edu|ac)$/.test(parts.at(-2)!) ? -3 : -2);
	return own
		.join(".")
		.replace(/\p{N}+/gu, FIGURE)
		.replace(/[^a-z#.-]/g, "")
		.slice(0, 60);
}

export type Sent = { readonly from: string; readonly subject?: string; readonly text: string };
/** All that is ever sent of a message. `site`: of a mail, its sender's domain. */
export function sentOf(of: {
	readonly from: string;
	readonly site: string;
	readonly group: boolean;
	readonly subject: string;
	readonly text: string;
}): Sent {
	const name = cut(of.from, MOST.from);
	const site = siteOf(of.site);
	const who = /\p{L}/u.test(name.replace(/\[\w+\]/g, "")) ? name : "unknown";
	return {
		from: `${who}${site === "" ? "" : ` (${site})`}${of.group ? " (in a group)" : ""}`,
		...(of.subject.trim() === "" ? {} : { subject: cut(of.subject, MOST.subject) }),
		text: cut(of.text, MOST.text),
	};
}
