// What a person should know of a text before letting it go: the sites it names, however they are written, and whether it
// has letters nobody sees.

/** Whatever leaves no mark, fills a gap, or turns around what is beside it. */
const UNSEEN = /[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Co}\p{Cn}\u2800\u3164\uffa0\u{1d159}]|(?![\n\t])\p{Cc}/u;
/** Emoji are made with some of those, and show. */
const EMOJI = /\p{RGI_Emoji}/gv;
export const hidden = (text: string): boolean => UNSEEN.test(text.replace(EMOJI, "").replaceAll("\r\n", "\n"));

/** With a scheme, or two bars of any kind: what follows is a place, whatever its name. */
const SCHEME =
	/(?:\b[a-z][a-z0-9+.-]{1,20}:|(?<![\p{L}\p{N}:\\/]))[\\/]{2,}((?:[^\s\\/?#<>"'()[\]{}]*@)?\[[0-9a-f:.]+\](?::\d+)?|[^\s\\/?#<>"'()[\]{}]+)/giu;
/** Names with dots; the last part of letters, or all of numbers. */
const NAMED =
	/(?<![\p{L}\p{N}_.-])((?:[\p{L}\p{N}](?:[\p{L}\p{N}_-]*[\p{L}\p{N}])?\.)+(?:xn--[a-z0-9-]+|\p{L}{2,24})|(?:\d{1,3}\.){3}\d{1,3})(?![\p{L}\p{N}_-])/giu;
/** Files people name in a mail; without a path after them they are no site. */
const FILES = /\.(pdf|docx?|xlsx?|pptx?|csv|txt|png|jpe?g|gif|webp|heic|mp[34])$/i;
/** As people write one so that it isn't pressed: `robo[.]example`. */
const BROKEN = /\s?(?:\[\s*(?:\.|dot|punto)\s*\]|\(\s*(?:\.|dot|punto)\s*\)|\{\s*(?:\.|dot|punto)\s*\})\s?/gi;
const DOTS = /[\u3002\uff0e\uff61]/g;

/** The sites `text` would lead to where links are made of what looks like one, in the order they come. */
export function sites(text: string): string[] {
	// As a browser reads them: wide letters and other dots are the plain ones.
	const plain = text
		.replace(EMOJI, " ")
		.normalize("NFKC")
		.replace(DOTS, ".")
		.replace(/[\p{Default_Ignorable_Code_Point}]/gu, "")
		.replace(BROKEN, ".")
		.replaceAll("[:]", ":");
	const found = new Set<string>();
	for (const [, place] of plain.matchAll(SCHEME)) found.add(place!.split("@").at(-1)!.toLowerCase());
	for (const match of plain.matchAll(NAMED)) {
		const name = match[1]!.toLowerCase();
		const after = plain[match.index + match[0].length];
		if (FILES.test(name) && after !== "/" && after !== "?") continue;
		if (![...found].some((each) => each === name || each.startsWith(`${name}:`))) found.add(name);
	}
	return [...found];
}
