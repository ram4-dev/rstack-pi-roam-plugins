// The piece of a captain's address: the issue open beside its chat, and whether it takes the whole screen. So Back
// closes it, and a reload or a copied link shows it again.

import type { RouteShape } from "@earendil-works/pi-roam/v1/web";
import { parseRef, refOf } from "./github-contract.ts";

export type CaptainRoute = {
	/** The open issue: its number in the logbook, or `owner/name#number` on GitHub; `null`: the list. */
	readonly issue: string | null;
	readonly full: boolean;
};

export const LIST: CaptainRoute = { issue: null, full: false };

const FULL = "full";

/** No segment (the list), `issue/<number>` or `issue/<owner>/<name>/<number>`, then `full`. */
export const captainRoute: RouteShape<CaptainRoute> = {
	parse: (segments) => {
		if (segments.length === 0) return { value: LIST, inner: [] };
		const [first, ...rest] = segments;
		const full = rest.length % 2 === 0;
		const where = full ? rest.slice(0, -1) : rest;
		const issue = first === "issue" && (!full || rest.at(-1) === FULL) ? issueAt(where) : undefined;
		return issue === undefined ? undefined : { value: { issue, full }, inner: [] };
	},
	format: ({ issue, full }) => {
		if (issue === null) return [];
		const at = parseRef(issue);
		const where = at === undefined ? [issue] : [...at.repo.split("/"), String(at.number)];
		return ["issue", ...where, ...(full ? [FULL] : [])];
	},
};

/** The issue one segment (a number) or three (owner, name, number) name. */
function issueAt(where: readonly string[]): string | undefined {
	const [first = "", name = "", number = ""] = where;
	if (where.length === 1) return /^[1-9]\d{0,8}$/.test(first) ? first : undefined;
	if (where.length !== 3) return undefined;
	const ref = refOf(`${first}/${name}`, Number(number));
	return parseRef(ref) === undefined ? undefined : ref;
}
