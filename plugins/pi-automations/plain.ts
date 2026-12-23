/** The words of a short Markdown text on one line, for where none is drawn: no marks, no address of a link. */
export function plain(markdown: string): string {
	return markdown
		.replace(/^\s*(```|~~~).*$/gm, " ")
		.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/^\s*(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
		.replace(/(\*\*|__|~~|`)(?=\S)([\s\S]*?\S)\1/g, "$2")
		.replace(/(^|[\s(])[*_](?=\S)([^*_\n]*\S)[*_](?=$|[\s).,;:!?])/gm, "$1$2")
		.replace(/\s+/g, " ")
		.trim();
}
