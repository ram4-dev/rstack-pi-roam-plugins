// A mail's HTML as words, for an agent: what its person would see, one block to a line, and where each link leads. What
// the mail hides from its reader is left out, as far as its own marks tell.

import { textOf as entities } from "./decode.ts";
import { sanitize } from "./vendor/mail-libs.cjs";

const BLOCKS = ["p", "div", "li", "tr", "table", "blockquote", "pre", "h1", "h2", "h3", "h4", "h5", "h6"];
/** Hidden by its own style: what a stranger writes for a program to read and not for the person. */
const HIDDEN =
	/(^|;)\s*(display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(\.0+)?\s*(;|$|!)|(font-size|(max-)?height)\s*:\s*0(px|pt|em|rem|%)?\s*(;|$|!)|mso-hide\s*:\s*all)/i;

export function plainOf(html: string): string {
	const kept = sanitize(html, {
		allowedTags: [...BLOCKS, "br", "a", "td", "th"],
		allowedAttributes: { a: ["href"] },
		allowedSchemes: ["http", "https", "mailto"],
		nonTextTags: ["script", "style", "textarea", "option", "noscript", "title", "head"],
		// Whatever its name: taken for one whose text is thrown away.
		transformTags: {
			"*": (tagName, attribs) =>
				"hidden" in attribs || HIDDEN.test(attribs.style ?? "")
					? { tagName: "script", attribs: {} }
					: { tagName, attribs },
		},
	});
	const words = kept
		.replace(/\s+/g, " ")
		.replace(/<a href="(https?:[^"]*)"[^>]*>(.*?)<\/a>/g, (_all, href: string, says: string) =>
			says.replace(/<[^>]*>/g, "").trim() === "" ? "" : `${says} <-${href}->`,
		)
		.replace(/<br[^>]*>/g, "\n")
		.replace(new RegExp(`</(${BLOCKS.join("|")})>`, "g"), "\n")
		.replace(/<\/t[dh]>/g, " ")
		.replace(/<(?!-)[^>]*>/g, "")
		.replace(/<-(.*?)->/g, "($1)");
	return tidy(entities(words));
}

/** Without what doesn't show and could say something else to a program. */
export const tidy = (text: string): string =>
	text
		.replace(/\r\n?/g, "\n")
		.replace(
			/\u00ad|\u034f|\u061c|\u180e|[\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff\u{e0000}-\u{e0fff}]/gu,
			"",
		)
		.replace(/[ \t\u00a0]+/g, " ")
		.replace(/ ?\n ?/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
