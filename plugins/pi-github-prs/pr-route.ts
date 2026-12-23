import type { RouteShape } from "@earendil-works/pi-roam/v1/web";

export type PrRef = { owner: string; repo: string; number: number };

function reference(owner: string, repo: string, rawNumber: string): PrRef | undefined {
	if (
		!/^[\da-z](?:[\da-z-]{0,38})$/i.test(owner) ||
		!/^[\da-z_.-]{1,100}$/i.test(repo) ||
		repo === "." ||
		repo === ".." ||
		!/^[1-9]\d{0,9}$/.test(rawNumber)
	)
		return undefined;
	return { owner, repo, number: Number(rawNumber) };
}

/** The PR an address of github.com is about, whichever of its pages it names (its files, a commit, a comment). */
export function parsePrUrl(href: string): PrRef | undefined {
	const url = URL.parse(href);
	if (url === null || url.username || url.password) return undefined;
	if (url.origin !== "https://github.com" && url.origin !== "https://www.github.com") return undefined;
	const match = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)(?:\/(?:files|checks|commits|changes|conflicts)(?:\/.*)?)?\/?$/.exec(
		url.pathname,
	);
	return match === null ? undefined : reference(match[1]!, match[2]!, match[3]!);
}

const SHORT = /^([\w.-]+)\/([\w.-]+)(?:#|\/pull\/)(\d+)$/;

/** What a person types or pastes for a PR: its address, with or without `https://`, or `owner/repo#12`. */
export function parsePr(typed: string): PrRef | undefined {
	const text = typed.trim().replace(/^<(.*)>$/, "$1");
	const short = SHORT.exec(text);
	if (short !== null) return reference(short[1]!, short[2]!, short[3]!);
	return parsePrUrl(`https://${text.replace(/^https?:\/\//i, "")}`);
}

export type Found = { ref: PrRef; start: number; end: number };

/** The PRs plain text names: addresses, and `owner/repo#12` (which may be an issue: only GitHub knows). */
export function prsIn(text: string): Found[] {
	const found: Found[] = [];
	const names =
		/(?:https?:\/\/)?(?:www\.)?github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+(?:[/?#][^\s<>"'`)\]»”’]*)?|(?<![\w./@#-])[\w-]+\/[\w.-]+#\d+(?!\w)/gi;
	for (const match of text.matchAll(names)) {
		// A sentence's own full stop or comma is not the address's.
		const name = match[0].replace(/[.,;:!?]+$/, "");
		const ref = parsePr(name);
		if (ref !== undefined) found.push({ ref, start: match.index, end: match.index + name.length });
	}
	return found;
}

export function prUrl(pr: PrRef): string {
	return `https://github.com/${pr.owner}/${pr.repo}/pull/${pr.number}`;
}

/** `owner/repo#12`. */
export const prName = ({ owner, repo, number }: PrRef) => `${owner}/${repo}#${number}`;

/** Where the panel is: at a PR, or at its start, where one is chosen (`undefined`: opened from the "+" menu). */
export type PrPlace = PrRef | "start" | undefined;

export const prRoute: RouteShape<PrPlace> = {
	parse: (segments) => {
		if (segments.length === 0) return { value: undefined, inner: [] };
		if (segments.length === 1 && segments[0] === "start") return { value: "start", inner: [] };
		if (segments.length !== 3) return undefined;
		const value = reference(segments[0]!, segments[1]!, segments[2]!);
		return value === undefined ? undefined : { value, inner: [] };
	},
	format: (at) => (at === undefined ? [] : at === "start" ? ["start"] : [at.owner, at.repo, String(at.number)]),
};
