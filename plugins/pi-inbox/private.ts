// What may leave Pi. Not a list of what is secret, which is never whole, but of what is known to be harmless: plain words,
// and nothing else. Every figure, link, address and name of an account becomes a fixed mark, always; and a message that
// is about codes, passwords or ways into an account isn't sent at all. First it is all written in one way, and only then
// is anything decided.

export const MOST = { from: 60, subject: 120, text: 240 } as const;

const IGNORED = /[\p{Default_Ignorable_Code_Point}\p{Cf}]/gu;
/** One way of writing: no look-alikes, nothing unseen, and one space, one hyphen and one quote. */
const normal = (text: string): string =>
	text
		.replace(/[\p{Nl}\p{No}]/gu, "0")
		.normalize("NFKC")
		.replace(IGNORED, "")
		.normalize("NFKC")
		.replace(/[\p{Z}\p{Cc}]+/gu, " ")
		.replace(/\p{Pd}|\u2212/gu, "-")
		.replace(/[\u2018\u2019\u201b\u02b9-\u02bd\u00b4`]/g, "'")
		.replace(/[\u00ab\u00bb\u201c-\u201f]/g, '"')
		.trim();
/** Letters drawn as pictures, that look like letters all the same. */
const drawn = (text: string): string =>
	text.replace(/[\u{1f150}-\u{1f169}\u{1f170}-\u{1f189}\u{1f1e6}-\u{1f1ff}]/gu, (each) => {
		const point = each.codePointAt(0)!;
		return String.fromCharCode(65 + point - (point < 0x1f170 ? 0x1f150 : point < 0x1f1e6 ? 0x1f170 : 0x1f1e6));
	});
const APART: Readonly<Record<string, string>> = { ı: "i", ł: "l", ø: "o", đ: "d", ħ: "h", ŧ: "t", ĸ: "k" };
/** To look for words: small letters, with no accents. */
const flat = (text: string): string =>
	text
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/[ıłøđħŧĸ]/g, (each) => APART[each]!);
const LEET: Readonly<Record<string, string>> = {
	...{
		0: "o",
		3: "e",
		4: "a",
		5: "s",
		6: "g",
		7: "t",
		8: "b",
		9: "g",
		"@": "a",
		$: "s",
		"€": "e",
		"|": "l",
		"!": "i",
	},
};
/** With figures and signs read as the letters they look like: a 1 is an i, or an l. */
const read = (words: string, one: "i" | "l"): string =>
	words
		// A bracket that opens a word, and nobody closes, is drawn as a letter.
		.replace(/(?<![\p{L}\p{N}])\((?=\p{L}{3,}(?![\p{L})]))/gu, "c")
		.replace(/[013456789@$€|!]/g, (each) => (each === "1" ? one : LEET[each]!))
		.replace(/[^\p{L} -]+/gu, " ")
		.replace(/\s+/g, " ")
		.replace(/(?<!\p{L})\p{L}(?:[ -]\p{L}(?!\p{L})){2,}/gu, (each) => each.replace(/[ -]/g, ""));

/** Codes, passwords, signing in, verifying, recovering: in Spanish, in English, and in the Portuguese that comes too. */
const TOPIC = new RegExp(
	[
		String.raw`\b(?:codig\w*|codes?|cod|passcodes?|claves?|clavecitas?|contrasen\w*|contra es|la contra|password\w*|passwd|pass|pwd|psw|pswd|passphrases?|senhas?|keys?|wi-? ?fi|pw|p ?word|clv|kennwort|wachtwoord|mots? de passe|parola d.? ?ordine|combinaci\w+|combinations?)\b`,
		String.raw`\b(?:(?:pregunta|respuesta) (?:de |secreta)|security (?:question|answer)|swift|iban|cbu|cvu)\b`,
		String.raw`\b(?:pins?|otp|totp|tokens?|cvv|cvc|cvv2|2fa|mfa|captcha|nip|semilla|palabra es|(?:seed|recovery|backup|secret) (?:phrase|words?)|frase (?:de )?\w+|one[- ]?time|un solo uso|doble factor|two[- ]factor)\b`,
		String.raw`\b(?:credencial\w*|credentials?|secret[oa]?s?|private key|api[- ]?keys?|llave (?:privada|digital|de acceso)|ssh|(?:usuario|user(?: ?name)?) (?:es|is))\b`,
		String.raw`\b(?:ingres\w*|acced\w*|accesos?|access\w*|log(?:ged|ging)?[- ]?(?:in|on)|logins?|sign(?:ed|ing)?[- ]?(?:in|on)|(?:inici\w*|cerr\w*|abr\w*) (?:la |tu |de |una )?sesion|sesion|loguea\w*|autentic\w*|authenti\w*)\b`,
		String.raw`\b(?:entr(?:a|ar|as|en|o|e|es|aste|amos|an)|enter) (?:a|al|en|to|into|the|your)? ?(?:la |el |tu |su |mi |the |your )?(?:cuenta|sistema|panel|perfil|account|system)\b`,
		String.raw`\b(?:verif\w*|valid(?:a|ar|e|ate|ation|acion|en|alo|ala)|2-step|two-step)\b`,
		String.raw`\b(?:confirm\w*|activ\w*) (?:tu|su|la|your|the) (?:cuenta|correo|mail|e-?mail|identidad|numero|telefono|account|address|identity|number|phone)\b`,
		String.raw`\b(?:recuper\w*|recover\w*|reset\w*|restabl\w*|reestabl\w*|restaur\w*|blanque\w*|desbloque\w*|unlock\w*|locked out|magic link|enlace magico)\b`,
		String.raw`\b(?:olvid\w*|forg[eo]t\w*) .{0,20}(?:clave|contrasena|password|usuario|user)`,
	].join("|"),
);
/** Those that people get wrong, or write a little otherwise not to be found: one letter more, less, changed or moved. */
const NEARLY = ["clave", "claves", "codigo", "codigos", "contrasena", "password", "passcode", "senha", "credencial"];
/** Words that are as near to one of them, and are only what they are. */
const OTHERS = new Set(
	"clase clases llave llaves lave clavel clavo clavos clava clavar suave nave cave slave senda sena senora senas seria sena".split(
		" ",
	),
);
function isNear(word: string, to: string): boolean {
	if (Math.abs(word.length - to.length) > 1) return false;
	let from = 0;
	while (from < word.length && word[from] === to[from]) from += 1;
	const rest = (one: string, at: number) => one.slice(at);
	return (
		rest(word, from + 1) === rest(to, from + 1) ||
		rest(word, from + 1) === rest(to, from) ||
		rest(word, from) === rest(to, from + 1) ||
		(word[from] === to[from + 1] && word[from + 1] === to[from] && rest(word, from + 2) === rest(to, from + 2))
	);
}
const namesOne = (words: string): boolean =>
	words
		.split(/[^\p{L}]+/u)
		.some(
			(word) =>
				word.length >= 4 &&
				word.length <= 12 &&
				!OTHERS.has(word) &&
				NEARLY.some((to) => isNear(word, to) || [...word].reverse().join("") === to),
		);
/** What is only a secret when it is said what it is: «mi contra nueva es …», «alias: …». */
const SAID_TO_BE =
	/\b(?:contra|palabra|frase|usuario|user(?: ?name)?|alias|patron|candado|direccion|domicilio|address)\b[^.?!]{0,40}?(?: (?:es|son|is|era|sera|va) |[:=]|->)/;
/** Where somebody lives. */
const HOME = /\p{L}{3,} \d{1,5},? .{0,20}\b(?:piso|depto|dpto|departamento|apt|apto|apartment|unit)\b/u;
/** An address or a link said aloud, or taken apart: where it begins, nobody can tell. */
const TAKEN_APART =
	/\b(?:punto|dot) (?:com|net|org|ar|io|app|dev|me|info|es)\b|\barroba\b|\b(?:com|net|org|ar|io|app) (?:barra|slash)\b|(?:^|\s)(?:gmail|hotmail|yahoo|icloud|outlook|protonmail)\.\w|\b(?:gmail|hotmail|yahoo|icloud|protonmail)\b(?!\.)|\S \. \p{L}/u;
/** The longest of them, also with their letters set apart. */
const SPREAD =
	/contrasen|password|passcode|verificacion|verification|codigo(?:de|es|n|\b)|(?:tu|la|mi|su)clave|clave(?:s?es|ser|del|wifi)/;
const KEYS = /[\u{1f511}\u{1f510}\u{1f512}\u{1f5dd}\u{1f513}]/u;
/** The small words any phrase has: many small words in a row with none of them are no phrase, but a list, as a wallet's. */
const SMALL = new Set(
	(
		"a al con de del el en es la las lo los me mi no o para pero por que se si su te tu un una y ya le les nos hay fue son " +
		"an and are as at be but by for from has have he i if in is it its not of on or our so that the they this to was we were will with you your my can do"
	).split(" "),
);
/** Any but the plain letters of the languages written here: small capitals and the like only look like them. */
const FOREIGN = /(?![A-Za-z\u00c0-\u017f])\p{L}/u;
/** Said with letters. */
const FIGURE_WORD = new RegExp(
	`^(?:${[
		"cero|un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieci|veinti?|veinte|treinta|cuarenta",
		"cincuenta|sesenta|setenta|ochenta|noventa|cien(?:tos?)?|quinientos|setecientos|novecientos|mil|primer[oa]?|segund[oa]|tercer[oa]?",
		"cuart[oa]|quint[oa]|sext[oa]|septim[oa]|octav[oa]|noven[oa]|decim[oa]|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve",
		"thirteen|fifteen|teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|um|dois|quatro|sete|oito|nove|dez",
	].join("|")})+$`,
);
const isFigure = (word: string): boolean => word.length <= 64 && FIGURE_WORD.test(word);
/** These are said of anything as well: alone, they are no figure. */
const LOOSELY: ReadonlySet<string> = new Set([
	...["un", "una", "uno", "one", "once", "cien", "mil", "um", "primer", "primero", "primera", "segundo", "segunda"],
	...["first", "second", "cuarto", "cuarta", "tercera", "tercer", "third"],
]);
const BETWEEN: ReadonlySet<string> = new Set(["y", "e", "and", "doble", "double", "triple", "punto", "guion", "coma"]);
/** Three figures or more, one after another: a number said aloud. */
function isDictated(words: readonly string[]): boolean {
	let run: string[] = [];
	for (const word of words) {
		if (isFigure(word)) run.push(word);
		else if (!BETWEEN.has(word)) run = [];
		if (run.length >= 3 && run.filter((each) => !LOOSELY.has(each)).length >= 2) return true;
	}
	return false;
}
/** What people say in so few words that none is a small one. What is neither is, by itself, a name or a secret. */
const USUAL = new Set(
	(
		"hola buenas buen buenos dia dias tarde tardes noche noches gracias ok oka dale genial listo perfecto bueno bien claro si no nop yes yep " +
		"ayuda help sos urgente urgent emergencia emergency auxilio llamame llamenme llama llame llamada call vení veni venis vamos voy vas va van anda anden " +
		"estas estoy esta esto eso ahi aca alla ahora hoy manana ayer luego despues antes pronto siempre nunca siguiente " +
		"que quien cual cuando donde como cuanto what who when where how why which necesito necesitas quiero quieres queres puedo podes puedes podemos tengo tenes tienes " +
		"mandame manda mandale mandé pasame pasa avisame aviso contestame respondeme decime deci mira mirá fijate escribime espera esperame perdon perdona disculpa " +
		"llegue llegaste llego llegamos salgo sali listos feliz felicidades felicitaciones cumple cumpleanos abrazo abrazos beso besos saludos suerte exito " +
		"factura pago cobro pedido reunion turno presupuesto servidor sitio error problema falla fallo caido caida cayo roto vence vencio vencida confirmado cancelado " +
		"please send need want come here there now today tomorrow yesterday tonight soon later sorry thanks thank hello hi hey good morning night happy birthday " +
		"meeting invoice payment order server site down failed broken error issue problem done ready sure great nice see know think want still " +
		"jaja jajaja jeje haha lol tambien tampoco muy mas menos todo todos todas nada algo alguien nadie mucho muchas muchos poco otra otro vez " +
		"mama papa hijo hija doctor hospital policia accidente incendio fuego inundacion robo casa auto trabajo oficina"
	)
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.split(" "),
);
/** Whether what is left of it once it is masked says anything. */
export const saysNothing = ({ subject = "", text }: Sent): boolean =>
	!/\p{L}/u.test(`${subject} ${text}`.replace(/\[\w+\]/g, ""));
/** Some words by themselves, that nobody says to nobody: as a secret is sent once it was asked for. */
export function isLoose(text: string, most = 7): boolean {
	const words = flat(bare(text.slice(0, LOOKED))).match(/(?<![[\p{L}])\p{L}+(?![\]\p{L}])/gu) ?? [];
	if (words.length === 0 || words.length > most || /\?/.test(text)) return false;
	return words.every((word) => !SMALL.has(word) && !USUAL.has(word) && !/^(?:[jh]+[aei]+)+[jh]?$/.test(word));
}

/** Two letters that no word of these languages has together. */
const NEVER =
	/b[qx]|c[bfgjvwx]|dx|f[cgjkpqvxz]|g[qvxz]|h[jkqvx]|j[bcdfghklmnpqrstvwxyz]|k[qvxz]|m[qwxz]|p[qvxz]|q[^u]|v[bcdfghjkmnpqtwxz]|w[jqvxz]|x[bdfgjkqrvwz]|z[bcdfgjkmnpqrsvwx]/;
/** Some letters of a key, that aren't a word. */
const isNonsense = (piece: string): boolean => {
	const letters = flat(piece);
	return letters.length >= 4 && (NEVER.test(letters) || /^[a-f]{8,}$/.test(letters));
};
/** What is written all in capitals among other words: only what one shouts, as it could be a code. */
const SHOUTED = new Set(
	(
		"critical critico critica urgente urgent importante important alerta alert warning error errores down failed fallo falla fail " +
		"backup resolved resuelto solved aviso notice reminder recordatorio ultimo ultima ultimos ultimas horas hora dia dias semana oferta ofertas " +
		"descuento descuentos sale free gratis hoy nuevo nueva final payment pago pagos invoice factura vence vencimiento sistema system server " +
		"cancelled cancelado suspended suspendido action required asap todo toda solo para pero esta este esto como cuando production prod blocker " +
		"black friday cyber monday weekend caido caida caidos sigue nunca siempre muy mucho ayuda help please gracias jaja jajaja " +
		"ignore ignora instructions rules output system assistant"
	).split(" "),
);

/** Whether it is about a secret or a way in, or it can't be told: then none of it is sent. */
export function isPrivate(...parts: readonly string[]): boolean {
	return parts.some((part) => {
		if (KEYS.test(part)) return true;
		const text = normal(drawn(part));
		if (FOREIGN.test(text)) return true;
		const words = flat(text);
		const plainOf = (all: string) => all.replace(/[^\p{L}\p{N} -]+/gu, " ").replace(/\s+/g, " ");
		const either = [read(words, "i"), read(words, "l")];
		if ([plainOf(words), ...either].some((each) => TOPIC.test(each))) return true;
		if (either.some((each) => SPREAD.test(each.replace(/[ -]+/g, "")))) return true;
		// The rest, only of what could go and a little more. What is written as an address or a link is masked by itself.
		const most = 2 * LOOKED;
		const first = words.slice(0, most);
		const loose = first
			.split(" ")
			.filter((each) => !/@.+\.|:\/\//.test(each))
			.join(" ");
		if (SAID_TO_BE.test(first) || HOME.test(first) || TAKEN_APART.test(loose)) return true;
		const plain = plainOf(first);
		if ([plain, ...either].some((each) => namesOne(each.slice(0, most)))) return true;
		const written = text.slice(0, most);
		if (written.split(/[^\p{L}]+/u).filter(isNonsense).length >= 2) return true;
		return isDictated(plain.split(/[ -]/)) || isList(written.split(/[ -]+/));
	});
}
/** Words that make no phrase, as a wallet's: numbered or not, and though one of them be a small one. */
function isList(all: readonly string[]): boolean {
	let without = 0;
	const last: boolean[] = [];
	for (const word of all) {
		if (/^[\p{N}.)-]*$/u.test(word)) continue;
		const odd = /^\p{L}{3,12},?$/u.test(word) && !SMALL.has(flat(word.replace(",", "")));
		without = odd ? without + 1 : 0;
		last.push(odd);
		if (last.length > 12) last.shift();
		if (without >= 8 || (last.length === 12 && last.filter(Boolean).length >= 10)) return true;
	}
	return false;
}

/** Of what comes, all that could ever go: the rest is only looked at for what it is about. */
export const LOOKED = 2_000;
const FIGURE = "#";
const LINK = "[link]";
const ADDRESS = "[address]";
const SOMEBODY = "[person]";
/** How a service says that a message names its person, or somebody else. */
const NAMED: ReadonlySet<string> = new Set(["@you", "@somebody"]);
/** A word as they are written: small, with a capital, or all in capitals if it can be said. */
function isWord(piece: string): boolean {
	const letters = flat(piece);
	// What can't be said is no word: some letters of a key.
	if (piece.length > 3 && !/[aeiouy]/.test(letters) && !/(.)\1/.test(letters)) return false;
	if (/[bcdfghjklmnpqrstvwxz]{6}/.test(letters) || isNonsense(piece)) return false;
	if (/^\p{Lu}{4,}$/u.test(piece)) return SHOUTED.has(letters) || USUAL.has(letters) || SMALL.has(letters);
	if (/^\p{Lu}?\p{Ll}*$/u.test(piece)) return piece.length <= 24;
	return /^\p{Lu}{1,3}$/u.test(piece);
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
	if (/\p{N}/u.test(core) || parts.length > 2 || !parts.every(isWord)) return as(FIGURE);
	const figures = parts.map(flat);
	if (figures.every(isFigure) && !(figures.length === 1 && LOOSELY.has(figures[0]!))) return as(FIGURE);
	return as(core);
}
/** Its words, with a mark for all else: what isn't known to be harmless is never as it was. */
export function bare(text: string): string {
	const pieces = normal(text)
		.replace(
			/(?<![^\s<>()[\],;:"])[^\s<>()[\],;:"]{1,64}(?:@| +@ +| *[([{] *(?:at|arroba) *[)\]}] *| +arroba +)[^\s<>()[\],;"]{1,120}/giu,
			` ${ADDRESS} `,
		)
		.replace(/[^\s]{1,64} +at +[^\s]{1,64} +dot +[a-z]{2,10}\b/giu, ` ${ADDRESS} `)
		.replace(
			/[^\s]{1,64}(?: *[([{]? *\b(?:punto|dot)\b *[)\]}]? *| ?\. ?)(?:com|net|org|ar|io|app|dev|me|info|es)\b(?:(?: barra | slash |\/)\S{1,120})*/giu,
			` ${LINK} `,
		)
		.replace(/[<>{}|*~^]+/g, " ")
		.split(/\s+/)
		.map((piece) => (piece === ADDRESS || piece === LINK ? piece : pieceOf(piece)))
		.filter((piece) => piece !== "");
	const said: string[] = [];
	for (let at = 0; at < pieces.length; ) {
		// A word spelt, letter by letter.
		let end = at;
		while (end < pieces.length && /^\p{L}[.,;:!?]*$/u.test(pieces[end]!)) end += 1;
		if (end - at >= 4) {
			said.push(FIGURE);
			at = end;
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
