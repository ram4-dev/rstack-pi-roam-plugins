export const hostOf = (url: string): string => {
	try {
		return new URL(url).hostname.toLowerCase();
	} catch {
		return "";
	}
};

/** Whether a link's words name another site than the one it goes to. */
export function deceives(says: string, url: string): boolean {
	const named = /(?:[\w-]+\.)+[a-z]{2,}/i
		.exec(says)?.[0]
		?.toLowerCase()
		.replace(/^www\./, "");
	const host = hostOf(url);
	return named !== undefined && host !== named && !host.endsWith(`.${named}`);
}
