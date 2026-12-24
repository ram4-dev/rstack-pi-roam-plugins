/** The start of a text of Markdown as one line of words, for a row that only hints at it. */
export function plainStart(text: string, most = 240): string {
	const words = text
		.replace(/```[\s\S]*?(?:```|$)/g, " ")
		.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/<[^>]+>/g, " ")
		.replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
		.replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, " ")
		.replace(/(\*\*|\*|~~|`)(?=\S)(.+?)(?<=\S)\1/g, "$2")
		.replace(/(?<!\w)(__|_)(?=\S)(.+?)(?<=\S)\1(?!\w)/g, "$2")
		.replace(/\s*\|\s*/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	return words.length > most ? `${words.slice(0, most).trimEnd()}…` : words;
}
