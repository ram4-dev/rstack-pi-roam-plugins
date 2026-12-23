// The two kinds of account: whose server each is, and who it signs in as. Nobody writes a server's name.

import type { Kind } from "./provider-kinds.ts";

export const PORT = 993;
/** https://developers.google.com/workspace/gmail/imap/imap-smtp and https://support.apple.com/en-us/102525 */
export const HOSTS: Readonly<Record<Kind, string>> = { gmail: "imap.gmail.com", icloud: "imap.mail.me.com" };

/** Who to sign in as, in the order to try. Apple: «usually the name», and the whole address where that fails. */
export const usersOf = (kind: Kind, address: string): readonly string[] =>
	kind === "icloud" ? [address.split("@")[0]!, address] : [address];
