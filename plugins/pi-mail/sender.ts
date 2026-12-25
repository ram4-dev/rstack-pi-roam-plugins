// Whether who writes for the first time seems a person, by what their mail and their address say, never by its words.
// Many services name themselves in no header, so no sign decides alone: against and for are counted, and what is left in
// doubt is told as that.

import type { Person } from "./index-db.ts";

/** Asked of the server too: what platforms that send for others leave, and what the person's own programs do. */
export const TRACES = [
	...["feedback-id", "x-auto-response-suppress", "x-mailer", "user-agent", "return-path", "errors-to"],
	...["x-ses-outgoing", "x-ses-configuration-set", "x-sg-eid", "x-sg-id", "x-mailgun-sid", "x-mailgun-variables"],
	...["x-mailgun-tag", "x-mandrill-user", "x-mc-user", "x-pm-message-id", "x-sib-id", "x-mailin-eid", "x-mj-mid"],
	...["x-campaign", "x-campaignid", "x-campaign-id", "x-csa-complaints", "x-report-abuse", "x-report-abuse-to"],
	...["x-sfdc-user", "x-sfmc-stack", "x-hubspot-correlation-id", "x-msys-api", "x-zendesk-from-account-id"],
];
/** What a mail says of how it was sent; none is `0`. */
export const PLATFORM = 1;
export const BY_HAND = 2;
/** A site's form: whom it is from says nothing of who wrote. */
export const FORM = 4;

const PLATFORMS =
	/@(?:[^@>]*\.)?(?:amazonses\.com|sendgrid\.(?:net|info)|geopod-ismtpd[^>]*|ismtpd[^>]*|mailgun\.(?:org|net)|mandrillapp\.com|mcsv\.net|mailchimpapp\.net|mtasv\.net|sparkpostmail\.com|mailjet\.com|sendinblue\.com|smtp-relay\.[^>]*|mailin\.fr|exacttarget\.com|salesforce\.com|hubspot(?:email)?\.(?:com|net)|zendesk\.com|freshdesk\.com|intercom[^>]*|customeriomail\.com|klaviyomail\.com)>?$/i;
const PROGRAMS =
	/phpmailer|swift ?mailer|nodemailer|javamail|wordpress|drupal|magento|prestashop|mailchimp|sendgrid|mailgun|brevo|sendinblue|mautic|salesforce|hubspot|marketo|amazon|mailjet|smtp2go|odoo|sap |\bcrm\b/i;
const CLIENTS =
	/\b(?:apple|iphone|ipad|ios|android) mail\b|microsoft (?:office )?outlook|thunderbird|airmail|\bspark\b|em client|k-?9 mail|evolution|mutt/i;

/** Two names under the same owner: `mail.empresa.com.ar` and `empresa.com.ar`. */
const SECOND = /^(?:com|co|net|org|gob|gov|edu|ac|info)$/;
export function ownerOf(domain: string): string {
	const parts = domain.toLowerCase().split(".").filter(Boolean);
	return parts.slice(parts.length > 2 && SECOND.test(parts.at(-2)!) ? -3 : -2).join(".");
}
const domainOf = (address: string): string => address.split("@").at(-1) ?? "";

/** `head`: the headers of `TRACES`, each in one line; `msgid`: its Message-ID. */
export function tracesIn(head: string, msgid: string, from: string): number {
	const value = (name: string) => new RegExp(`^${name}:[ \\t]*(.*)$`, "im").exec(head)?.[1]?.trim() ?? "";
	const program = `${value("x-mailer")} ${value("user-agent")}`;
	const back = /[^\s<>]+@[^\s<>]+/.exec(value("return-path"))?.[0] ?? "";
	// Sent on by the person's other mailbox, the way back is that one's.
	const sentOn = /^(?:srs[01]?[=+-]|[^@]*\+caf_=)/i.test(back);
	const elsewhere =
		back !== "" && !sentOn && (ownerOf(domainOf(back)) !== ownerOf(domainOf(from)) || /^bounces?[-+._=]/i.test(back));
	const platform =
		elsewhere ||
		PLATFORMS.test(msgid) ||
		PROGRAMS.test(program) ||
		TRACES.some((name) => !["x-mailer", "user-agent", "return-path"].includes(name) && value(name) !== "");
	if (platform) return PLATFORM;
	return CLIENTS.test(program) || /@mail\.gmail\.com>?$|\.prod\.outlook\.com>?$/i.test(msgid) ? BY_HAND : 0;
}

/** Where people have their own mailbox. */
const PERSONAL =
	/^(?:(?:gmail|googlemail|icloud|me|mac|aol|gmx|proton|protonmail|pm|zoho|mail|yandex|fastmail|tutanota|hey|ymail|rocketmail|msn|fibertel|arnet|speedy|ciudad)\.(?:com|me|net|org|ch|de|ru|com\.ar)|(?:hotmail|outlook|live|yahoo)\.[a-z.]{2,6})$/i;

/** An address, or a name, of a post and not of somebody. Without accents. */
const POSTS = new Set(
	(
		"info informacion information informes contacto contact contactus hola hello hi hey ola ventas venta sales soporte support " +
		"help helpdesk ayuda asistencia assist billing facturacion factura facturas invoice invoices cobranzas cobranza cobros pagos pago " +
		"payments payment admin administracion administrator administrador notificaciones notificacion notifications notification notify " +
		"alertas alerta alerts alert avisos aviso news newsletter noticias novedades boletin marketing promo promos promociones ofertas " +
		"equipo team teams service services servicio servicios cuenta cuentas account accounts security seguridad updates update " +
		"mail email correo mailer mailing system sistema sistemas orders order pedidos pedido compras compra reservas reserva booking bookings " +
		"rrhh hr careers jobs empleos community comunidad members feedback care customer customers cliente clientes atencion " +
		"comunicaciones comunicacion comunicados press prensa legal legales privacy office oficina store tienda shop turnos turno receipts " +
		"receipt recibos statements resumen resumenes welcome bienvenida events eventos webmaster hostmaster root daemon bot robot " +
		"api app digest reply messages message mensajes confirm confirmation confirmacion verify verification group grupo " +
		"operaciones operations finance finanzas tesoreria recepcion reception secretaria consultas social hub no"
	).split(" "),
);
const COMPANY =
	/^(?:sa|srl|sas|sl|slu|inc|llc|ltd|ltda|gmbh|corp|company|cia|co|via|online|oficial|official|foundation|fundacion|bank|banco|seguros|studio|estudio|universidad|university|hospital|clinica|gobierno|municipalidad)$/;
const plain = (text: string): string =>
	text
		.normalize("NFD")
		.replace(/\p{Mn}/gu, "")
		.toLowerCase();
const LONG = [...POSTS].filter((post) => post.length >= 6);
const isPost = (word: string): boolean => POSTS.has(word) || LONG.some((post) => word.startsWith(post));

/** The signs of who writes, one by one: `post`, a generic address; `company`, a name that is nobody's. */
export type Marks = {
	readonly post: boolean;
	readonly company: boolean;
	/** The address is somebody's name. */
	readonly named: boolean;
	/** At a provider of people's mailboxes. */
	readonly personal: boolean;
};
/** The same few write again and again. */
const KNOWN = new Map<string, Marks>();
export function marksOf(who: Person): Marks {
	const key = `${who.address} ${who.name}`;
	let marks = KNOWN.get(key);
	if (marks === undefined) {
		if (KNOWN.size > 5_000) KNOWN.clear();
		marks = read(who);
		KNOWN.set(key, marks);
	}
	return marks;
}
function read({ name, address }: Person): Marks {
	const [local = "", domain = ""] = plain(address).split("@");
	const words = local.split(/[^a-z]+/).filter((each) => each !== "");
	const said = plain(name)
		.replace(/\bs\.?\s?(a|r\.?\s?l|a\.?\s?s)\.?(?=\s|$)/g, (all) => all.replace(/[.\s]/g, ""))
		.split(/[^\p{L}\d]+/u)
		// Some write their address for a name.
		.filter((each) => each !== "" && !name.includes("@"));
	const label = ownerOf(domain)
		.split(".")[0]!
		.replace(/[^a-z\d]/g, "");
	const joined = said.join("");
	const personal = PERSONAL.test(domain);
	const post = words.length === 0 ? local === "" : words.some(isPost);
	/** The name is the domain's, or goes with it: «Notion», «Ana de Notion». */
	const brand =
		!personal && label.length >= 3 && (joined.includes(label) || (joined.length >= 4 && label.includes(joined)));
	const whole = words.join("");
	const isLabel = !personal && whole === label;
	const matches = said.some(
		(word) => word.length >= 3 && !isPost(word) && !COMPANY.test(word) && whole.includes(word) && word !== label,
	);
	const twoNames =
		words.length === 2 && words.every((word) => word.length >= 2) && /[._-]/.test(local) && said.length !== 1;
	const named = !post && !isLabel && (matches || twoNames);
	/** «Juan Pérez» at `juanperez.example`: a domain of their own. */
	const own = named && said.length >= 2 && joined === label;
	const company = said.some((word) => COMPANY.test(word) || isPost(word)) || (brand && !own);
	return { post, company, named, personal };
}

export const REPEATED = 3;
/** `person`: it counts; `doubt`: a first contact, told apart; the others say why it is a program's. */
export type Verdict = "person" | "doubt" | "platform" | "repeated";
/** `times`: how many mails of theirs there are, or conversations of who has a name, with none ever written to them. */
export function verdictOf(marks: Marks, traces: number, times: number): Verdict {
	const { post, company, named, personal } = marks;
	const repeated = times >= REPEATED;
	// Of who fills in a form there is only an address: one of a person's own, or it is looked at.
	if ((traces & FORM) !== 0) return personal ? "person" : "doubt";
	const platform = (traces & PLATFORM) !== 0;
	const against = [post, company, platform, repeated].filter(Boolean).length;
	const for_ = (personal ? 2 : 0) + (named ? 1 : 0) + ((traces & BY_HAND) !== 0 ? 1 : 0);
	if (for_ > against && against <= 1) return "person";
	// To be let go it takes two, and one of what only programs do: a small shop that writes by hand is only in doubt.
	if (against >= 2 && against > for_ && (platform || repeated)) return platform ? "platform" : "repeated";
	return "doubt";
}
