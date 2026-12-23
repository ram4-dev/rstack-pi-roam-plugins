// Why an account doesn't work, as a word the page says in the reader's language. Never what a server answered: that may
// carry an address, a token or anything else a stranger wrote.

export const TROUBLES = [
	/** The server refused the user or the password. */
	"password",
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

export class MailError extends Error {
	readonly trouble: Trouble;
	constructor(trouble: Trouble) {
		super(`mail: ${trouble}`);
		this.trouble = trouble;
	}
}

/** Those a person has to solve: trying again by itself would only lock the account. */
export const NEEDS_PERSON: ReadonlySet<Trouble> = new Set([
	"password",
	"imapOff",
	"expired",
	"client",
	"denied",
	"vault",
]);

const CERTIFICATE =
	/^(CERT_|DEPTH_ZERO_|SELF_SIGNED|UNABLE_TO_|ERR_TLS_CERT|HOSTNAME_MISMATCH|INVALID_CA|PATH_LENGTH|EPROTO$|ERR_SSL)/;
const OFF =
	/not enabled for imap|imap (access |use )?(is |has been )?(disabled|not enabled|turned off)|enable imap|application-specific/i;

/** What `error`, from a connection, is. */
export function troubleOf(error: unknown): Trouble {
	if (error instanceof MailError) return error.trouble;
	const { code, authenticationFailed, serverResponseCode, responseText, response } = (error ?? {}) as Record<
		string,
		unknown
	>;
	const words = `${typeof responseText === "string" ? responseText : ""} ${typeof response === "string" ? response : ""}`;
	if (authenticationFailed === true || serverResponseCode === "AUTHENTICATIONFAILED")
		return OFF.test(words) && !/application-specific/i.test(words) ? "imapOff" : "password";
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
