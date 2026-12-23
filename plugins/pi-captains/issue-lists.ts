// The captain's issues as its tool lists them: the logbook's own, then each linked repository's.

import { arr, int, nul, obj, opt, SessionId, type Static, str, union } from "@earendil-works/pi-roam/v1";
import type { Issue } from "./contract.ts";
import { GithubStatus, refOf, statusOf, type Tracker, Visibility } from "./github-contract.ts";

const Row = { title: str(), status: GithubStatus, session: union([SessionId, nul()]) };

export const IssueLists = obj({
	notice: str(),
	logbook: arr(obj({ id: int(), ...Row })),
	github: arr(
		obj({
			repo: str(),
			visibility: Visibility,
			/** `null`: never read. */
			asOf: union([str(), nul()]),
			problem: opt(str()),
			/** How many are open in all. */
			open: int(),
			issues: arr(obj({ id: str(), ...Row, labels: arr(str()), author: str(), url: str() })),
		}),
	),
});
export type IssueLists = Static<typeof IssueLists>;

export function issueLists(issues: readonly Issue[], tracker: Tracker): Omit<IssueLists, "notice"> {
	return {
		logbook: issues.map(({ id, title, status, session }) => ({ id, title, status, session })),
		github: tracker.repos.map(({ repo, visibility, issues: all, open, at, problem }) => ({
			repo,
			visibility,
			asOf: at === null ? null : new Date(at).toISOString(),
			...(problem === null ? {} : { problem: problem.detail }),
			open,
			issues: all.map(({ number, title, open: isOpen, labels, author, url }) => {
				const id = refOf(repo, number);
				return {
					id,
					title,
					status: statusOf(isOpen, labels),
					session: tracker.work.find((each) => each.ref === id)?.session ?? null,
					labels: [...labels],
					author,
					url,
				};
			}),
		})),
	};
}
