// Why a mail didn't go, as a word the page says in the reader's language.

export const SEND_TROUBLES = [
	...(["password", "appPassword", "web", "tooMany", "unavailable", "expired", "client", "denied"] as const),
	...(["network", "host", "notPublic", "certificate", "refused", "server", "vault", "imapOff", "state"] as const),
	/** It doesn't let this account write from that address. */
	"from",
	/** It takes no mail for one of them: `people` says whom. */
	"people",
	"big",
	/** As many as it lets out in a day. */
	"limit",
	/** It read it and said no. */
	"content",
	/** Pi couldn't write down that it was sending it, so it didn't. */
	"store",
	/** Pi stopped before it went. */
	"stopped",
	/** The account it was to go from isn't here any more. */
	"account",
	/** One of its files isn't here any more. */
	"files",
] as const;
export type SendTrouble = (typeof SEND_TROUBLES)[number];
