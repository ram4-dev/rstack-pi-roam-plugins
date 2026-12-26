// What never leaves Pi, and how short the rest is. Decided here, from the text alone, before anything is sent: with a
// code, a password or a way in, a message isn't sent at all; of any other, only its beginning, with no address, number or
// link in it.

export const MOST = { from: 80, subject: 120, text: 240 } as const;
/** How far a secret is looked for: well past what would be sent. */
const LOOKED = 4_000;

const SECRET_WORD =
	/c[oó]digo|\bcode\b|\bpin\b|\botp\b|\btoken|\bclaves?\b|contrase[nñ]a|passw|passcode|passphrase|\bcvv|\bcvc|2fa|one[- ]?time|un solo uso|verification|verificaci[oó]n|frase semilla|seed phrase|api[ _-]?key|\bsecret|credencial|credential/i;
/** A code as they are written: digits, digits in two halves, or letters and digits together. */
const CODE =
	/(?<![\d$.,/:-])\d{3}[- ]?\d{1,5}(?![\d.,/:]*\d)(?!\s*(?:hs|%))|\b(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9-]{5,}\b|\b(?=\w*\d)(?=\w*[a-z])\w{8,}\b/;
/** Told plainly: «la clave es girasol», "password: sunflower". */
const TOLD =
	/(?:\bclaves?|contrase[nñ]a|passw(?:or)?d|\bpass|\bpin|c[oó]digo|passcode|\bcode)\b[^.?!\n]{0,40}?(?:\bes\b|\bis\b|:|=)\s*["«“']?\S{3,}/i;
/** A way into an account: to recover it, to sign in, to confirm that it is theirs. */
const WAY_IN =
	/(?:restabl|recuper|reset|olvid|forg[eo]t|cambi[aáeé]|change|cre[aá]|create|set|define|defin[ií])[^.?!\n]{0,40}(?:\bclave|contrase|passw|\bacceso|\baccess)|(?:recuper|recover|unlock|desbloque|activ|confirm|verif|valid)[^.?!\n]{0,25}(?:\bcuenta|\baccount|\bcorreo|\be-?mail|identidad|identity)|magic link|enlace m[aá]gico|(?:enlace|link|bot[oó]n|button)[^.?!\n]{0,40}(?:ingres|entrar|iniciar sesi|sign[- ]?in|log[- ]?in|acced)|(?:sign[- ]?in|log[- ]?in|ingres[aoá]\w*|inici[aoá]\w* sesi[oó]n|entr[aá])[^.?!\n]{0,40}(?:enlace|link|bot[oó]n|button|https?:)/i;
/** Keys as programs write them. */
const KEY =
	/-----BEGIN|\b(?:sk|pk|rk|ghp|gho|ghs|github_pat|glpat|xox[abeprs]|AKIA|AIza|eyJ)[-_A-Za-z0-9]{8,}|\b(?=[\w+/-]*\d)(?=[\w+/-]*[A-Za-z])[\w+/-]{28,}/;

const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"'»”)\]]+/gi;
const hostOf = (url: string): string => {
	try {
		return new URL(/^www\./i.test(url) ? `https://${url}` : url).hostname.slice(0, 60);
	} catch {
		return "link";
	}
};
/** A link says only where it goes: what follows may be a way in. */
const linkless = (text: string): string => text.replace(LINK, (url) => `[${hostOf(url)}]${/[.,;:!?]*$/.exec(url)![0]}`);

/** Whether it has something that must not be sent, however well it is meant. */
export function isPrivate(subject: string, text: string): boolean {
	const whole = `${subject}\n${text}`.slice(0, LOOKED);
	const plain = linkless(whole);
	return KEY.test(plain) || TOLD.test(plain) || WAY_IN.test(whole) || (SECRET_WORD.test(plain) && CODE.test(plain));
}

/** Without links' ways, addresses or long numbers (a phone, a card, a document, an account), in one line. */
export const bare = (text: string): string =>
	linkless(text)
		.replace(/[^\s<>()"',;:]+@[^\s<>()"',;:]+/g, "[address]")
		.replace(/\+?\(?\d(?:[ ()-]?\d){6,}/g, "[number]")
		.replace(/\d{6,}|(?<!\$ ?)(?<![\d.])\d{1,3}(?:\.\d{3}){2,}(?![\d.]*\d)/g, "[number]")
		// Nothing that can't be seen, nor turns what is read around.
		.replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}]+/gu, " ")
		.replace(/\s+/g, " ")
		.trim();
const cut = (text: string, most: number): string => {
	const letters = [...bare(text.slice(0, LOOKED))];
	return letters.length <= most ? letters.join("") : `${letters.slice(0, most - 1).join("")}…`;
};

export type Sent = { readonly from: string; readonly subject?: string; readonly text: string };
/** All that is ever sent of a message. */
export const sentOf = ({ from, subject, text }: { from: string; subject: string; text: string }): Sent => ({
	from: cut(from, MOST.from),
	...(subject.trim() === "" ? {} : { subject: cut(subject, MOST.subject) }),
	text: cut(text, MOST.text),
});
