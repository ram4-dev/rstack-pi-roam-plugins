// What a person writes: words with bold, italics and lists, kept as the least HTML that says it. Whatever comes, only
// this goes on: into Pi's store, back to a page and out in a mail.

import { textOf } from "./decode.ts";
import { sanitize } from "./vendor/mail-libs.cjs";

const TAGS = ["div", "br", "b", "i", "ul", "ol", "li"];
const SAME: Readonly<Record<string, string>> = { strong: "b", em: "i", p: "div" };

export const clean = (html: string): string =>
	sanitize(html, {
		allowedTags: TAGS,
		allowedAttributes: {},
		nonTextTags: ["script", "style", "textarea", "option", "noscript", "title", "head", "template"],
		transformTags: Object.fromEntries(Object.entries(SAME).map(([from, to]) => [from, to])),
		nestingLimit: 20,
	});

const escaped = (text: string): string =>
	text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
/** Words with no marks of their own. */
export const richOf = (text: string): string =>
	text
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.map((each) => `<div>${each === "" ? "<br>" : escaped(each)}</div>`)
		.join("");

/** `clean` HTML as plain text, its lists with their marks. */
export function plainText(html: string): string {
	const lists: { ordered: boolean; at: number }[] = [];
	let out = "";
	/** A new line, unless one just began. */
	const fresh = () => {
		if (out !== "" && !out.endsWith("\n")) out += "\n";
	};
	for (const [, close, tag, words] of clean(html).matchAll(/<(\/?)(\w+)[^>]*>|([^<]+)/g)) {
		if (words !== undefined) out += textOf(words);
		else if (tag === "br") out += "\n";
		else if (tag === "ul" || tag === "ol") {
			fresh();
			if (close === "/") lists.pop();
			else lists.push({ ordered: tag === "ol", at: 0 });
		} else if (tag === "li" && close === "") {
			fresh();
			const list = lists.at(-1) ?? { ordered: false, at: 0 };
			list.at += 1;
			out += `${"  ".repeat(Math.max(lists.length - 1, 0))}${list.ordered ? `${list.at}.` : "-"} `;
		} else if (tag === "li" || tag === "div") fresh();
	}
	return out.replace(/[ \t]+$/gm, "").replace(/\n+$/, "");
}
export const isEmpty = (html: string): boolean => plainText(html).trim() === "";

const link = (html: string): string =>
	html.replace(/https?:\/\/[^\s<>"]*[^\s<>"'.,;:!?()[\]{}*_&]/g, (url) => `<a href="${url}">${url}</a>`);
const FONT = "font: 15px/1.5 -apple-system, Segoe UI, Roboto, sans-serif";
const PAPER = `style="${FONT}"`;
const QUOTE = `style="${FONT}; margin: 0; padding-left: 12px; border-left: 2px solid #c8c8d0; color: #555"`;

type Quoted = { readonly head: string; readonly text: string };
/** The two versions of a mail: what was written and, under it, what it answers, which is only ever words. */
export function versions(body: string, quote: Quoted | undefined, marked = true) {
	const said = clean(body);
	const text = [plainText(said)];
	let html = `<div ${PAPER}>${link(said)}</div>`;
	const lines = (words: string) => words.split("\n").map(escaped).join("<br>");
	if (quote !== undefined) {
		const mark = (each: string) => (!marked ? each : /^(>|$)/.test(each) ? `>${each}` : `> ${each}`);
		text.push("", quote.head, ...(marked ? [] : [""]), ...quote.text.split("\n").map(mark));
		html += `<br><div ${PAPER}>${lines(quote.head)}</div>`;
		html += marked
			? `<blockquote type="cite" ${QUOTE}>${lines(quote.text)}</blockquote>`
			: `<br><div ${PAPER}>${lines(quote.text)}</div>`;
	}
	return {
		text: text.join("\n"),
		html: `<!doctype html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`,
	};
}
