// When GitHub is asked for what needs the owner: at most once every ten minutes for the whole Pi, and only while a page
// with the Inbox on asks. There is no clock here: with nobody asking, nothing runs.

import { type Ctx, type PiRoamPrincipal, reportError } from "@earendil-works/pi-roam/v1";
import type { Needs } from "./contract.ts";
import { GithubError, type GithubRequest } from "./github.ts";
import { keyOf, needsOf, standings } from "./needs.ts";

type Root = Ctx<PiRoamPrincipal>;
export const EVERY_MS = 10 * 60_000;
/** Once it failed so many times in a row, it is said: one alone is put right by the next. */
const TRIES = 2;

type From = {
	readonly request: GithubRequest;
	/** Those the reports of the collies' flocks named. */
	readonly flock: (root: Root) => Promise<ReadonlySet<string>>;
	/** Keeps which are in conflict (`unknown`: as they were), and answers since when. */
	readonly conflicts: (
		seen: { readonly yes: readonly string[]; readonly unknown: readonly string[]; readonly at: number },
		root: Root,
	) => Promise<ReadonlyMap<string, number>>;
	readonly now?: () => number;
};

export function watching({ request, flock, conflicts, now = Date.now }: From) {
	let prs: Needs["prs"] = [];
	let known = false;
	let fails = 0;
	let next = 0;
	let asking: Promise<void> | undefined;

	const ask = async (root: Root) => {
		next = now() + EVERY_MS;
		try {
			const all = await standings(request);
			const keys = (conflict: "yes" | "unknown") => all.filter((each) => each.conflict === conflict).map(keyOf);
			const seen = { yes: keys("yes"), unknown: keys("unknown"), at: now() };
			const [since, theirs] = [await conflicts(seen, root), await flock(root)];
			prs = needsOf(all, { conflicts: since, flock: theirs, now: now() });
			known = true;
			fails = 0;
		} catch (error) {
			fails++;
			// Without `gh`, or an account in it ever, there is nothing to watch, and its own panel says so.
			const why = error instanceof GithubError ? error.text.key : "";
			if (why === "ghMissing" || (why === "ghSignIn" && !known)) fails = 0;
			else if (!(error instanceof GithubError)) reportError("github-prs: could not look at GitHub", error, root);
		}
	};
	/** `asServer`: whoever asked, a page that closes doesn't lose it for the others. */
	return async (asServer: (run: (root: Root) => Promise<void>) => Promise<void>): Promise<Needs> => {
		if (now() >= next)
			asking ??= asServer(ask).finally(() => {
				asking = undefined;
			});
		await asking;
		return { prs, late: fails >= (known ? TRIES : 1), again: Math.max(1_000, next - now()) };
	};
}
