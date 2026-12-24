// Why an account doesn't work, as a word the page says in the reader's language. Never what a server answered: that may
// carry an address, a token or anything else a stranger wrote.

export const TROUBLES = [
	/** The server refused the user or the password. */
	"password",
	/** It took the account's own password for what it is: it wants one made for an app. */
	"appPassword",
	/** Google wants the person to sign in on its page first. */
	"web",
	/** Too many tries, or too many at once. */
	"tooMany",
	/** The provider's service doesn't answer for now. */
	"unavailable",
	/** The provider has IMAP turned off for this account. */
	"imapOff",
	/** Google no longer honours the permission. */
	"expired",
	/** Google doesn't know the client ID or its secret. */
	"client",
	/** The person said no on Google's page, or left its box unticked. */
	"denied",
	/** What was pasted isn't the address of this sign-in. */
	"state",
	/** No connection. */
	"network",
	/** No server by that name. */
	"host",
	/** The name leads to a private address. */
	"notPublic",
	/** The server's certificate isn't valid for its name. */
	"certificate",
	/** It is there, and takes no connections. */
	"refused",
	/** It answered something that isn't IMAP, or cut off. */
	"server",
	/** The vault can't give the password back. */
	"vault",
] as const;
export type Trouble = (typeof TROUBLES)[number];

/** Who it signed in as: the address up to its `@`, or whole. */
export const TRIED_AS = ["short", "full"] as const;
/**
 * What a server may answer, of what is written here and nothing else: the codes of RFC 5530 and 3501, Google's own,
 * and how it answered when it gave no code.
 */
export const CODES = [
	...["ALERT", "AUTHENTICATIONFAILED", "AUTHORIZATIONFAILED", "CANNOT", "CLIENTBUG", "CONTACTADMIN", "EXPIRED"],
	...["INUSE", "LIMIT", "NOPERM", "OVERQUOTA", "PRIVACYREQUIRED", "SERVERBUG", "UNAVAILABLE", "WEBALERT"],
	...["NO", "BAD", "BYE", "CLOSED", "OTHER"],
] as const;
export type Code = (typeof CODES)[number];
/** One try to sign in, as it may be told to anyone: no address, no password, no word of the server's. */
export type Try = { readonly as: (typeof TRIED_AS)[number]; readonly code: Code };

export class MailError extends Error {
	readonly trouble: Trouble;
	readonly tries: readonly Try[];
	constructor(trouble: Trouble, tries: readonly Try[] = []) {
		super(`mail: ${trouble}`);
		this.trouble = trouble;
		this.tries = tries;
	}
}
export const triesOf = (error: unknown): readonly Try[] => (error instanceof MailError ? error.tries : []);

/** Those a person has to solve: trying again by itself would only lock the account. */
export const NEEDS_PERSON: ReadonlySet<Trouble> = new Set([
	...(["password", "appPassword", "web", "imapOff", "expired", "client", "denied", "vault"] as const),
]);
/** Those no other name to sign in as would solve; another try could make the first of them worse. */
export const SAME_FOR_ALL: ReadonlySet<Trouble> = new Set(["tooMany", "appPassword", "web", "imapOff"]);

const CERTIFICATE =
	/^(CERT_|DEPTH_ZERO_|SELF_SIGNED|UNABLE_TO_|ERR_TLS_CERT|HOSTNAME_MISMATCH|INVALID_CA|PATH_LENGTH|EPROTO$|ERR_SSL)/;
/** By a server's words, where its code doesn't say: only read here, never kept. */
const WORDS: readonly (readonly [Trouble, RegExp])[] = [
	["appPassword", /application-specific|app(lication)?[- ]password/i],
	[
		"imapOff",
		/not enabled for imap|imap (access |use )?(is |has been )?(disabled|not enabled|turned off)|enable imap/i,
	],
	["tooMany", /too many|rate limit|exceeded|throttl/i],
	["web", /web ?login required|log ?in via your web browser/i],
	["unavailable", /temporar|try again later|unavailable|system error|internal error/i],
];
const BY_CODE: Readonly<Record<string, Trouble>> = {
	...{ LIMIT: "tooMany", OVERQUOTA: "tooMany", INUSE: "tooMany", WEBALERT: "web" },
	...{ UNAVAILABLE: "unavailable", SERVERBUG: "unavailable" },
};

type Failure = {
	readonly code?: unknown;
	readonly authenticationFailed?: unknown;
	readonly serverResponseCode?: unknown;
	readonly responseStatus?: unknown;
	readonly responseText?: unknown;
	readonly response?: unknown;
	readonly reason?: unknown;
};
/** The server's answer to a sign-in, as a code of ours. */
export function codeOf(error: unknown): Code {
	const { serverResponseCode, responseStatus, code } = (error ?? {}) as Failure;
	const known = (given: unknown) => CODES.find((each) => each === given);
	return known(serverResponseCode) ?? known(responseStatus) ?? (typeof code === "string" ? "CLOSED" : "OTHER");
}

/** What `error`, from a connection, is. */
export function troubleOf(error: unknown): Trouble {
	if (error instanceof MailError) return error.trouble;
	const { code, authenticationFailed, serverResponseCode, responseText, response, reason } = (error ?? {}) as Failure;
	const words = [responseText, response, reason].filter((each) => typeof each === "string").join(" ");
	const coded = typeof serverResponseCode === "string" ? BY_CODE[serverResponseCode] : undefined;
	if (coded !== undefined) return coded;
	const said = WORDS.find(([, says]) => says.test(words))?.[0];
	if (said !== undefined) return said;
	if (authenticationFailed === true || serverResponseCode === "AUTHENTICATIONFAILED") return "password";
	if (typeof code !== "string") return "server";
	if (CERTIFICATE.test(code)) return "certificate";
	if (code === "ENOTFOUND") return "host";
	if (code === "ECONNREFUSED") return "refused";
	return /^(EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|ENETDOWN|ETIMEDOUT|ECONNRESET|EPIPE|CONNECT_TIMEOUT|NoConnection|EConnectionClosed|UND_ERR)/.test(
		code,
	)
		? "network"
		: "server";
}
