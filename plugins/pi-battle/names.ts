const MOST = 24;
/**
 * Anybody's name inside this page: no longer than what fits in a line, and in its own direction, so it moves nothing
 * around it. Pi takes names of up to 200 letters.
 */
export function shown(name: string): string {
	const clean = name.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").trim();
	const parts = [...new Intl.Segmenter().segment(clean)].map(({ segment }) => segment);
	const cut = parts.length > MOST ? `${parts.slice(0, MOST).join("")}…` : clean;
	return cut === "" ? "?" : `\u2068${cut}\u2069`;
}
