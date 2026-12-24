// The passwords Google and Apple make for one app: what they look like, and what a copy and paste adds to them.

import type { Kind } from "./provider-kinds.ts";

/** Google shows its 16 letters in four groups with spaces; Apple, with dashes. */
const SHAPES: Readonly<Record<Kind, RegExp>> = { gmail: /^[a-z]{16}$/, icloud: /^[a-z]{4}(-[a-z]{4}){3}$/ };
/** Spaces of any width, marks nobody sees, and what turns up where text was formatted. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: they are what it takes out.
const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
const DASHES = /[\u2010-\u2015\u2212\ufe58\ufe63\uff0d]/g;

export const looksRight = (kind: Kind, password: string): boolean => SHAPES[kind].test(cleanPassword(kind, password));

/**
 * What to send of what was pasted. One of the right shape goes as the provider writes it, without the spaces or with
 * the dashes that were lost or changed; anything else, only without what can't be seen and the spaces around it.
 */
export function cleanPassword(kind: Kind, pasted: string): string {
	const seen = pasted.replace(UNSEEN, "").trim();
	// Only what parts it in fours: another password may well have sixteen letters and a space.
	const groups = /^([a-z]{4})[\s-]*([a-z]{4})[\s-]*([a-z]{4})[\s-]*([a-z]{4})$/.exec(seen.replace(DASHES, "-"));
	return groups === null ? seen : groups.slice(1).join(kind === "gmail" ? "" : "-");
}
/** An address as it was meant: nothing unseen, no spaces. */
export const cleanAddress = (pasted: string): string => pasted.replace(UNSEEN, "").replace(/\s/g, "");
