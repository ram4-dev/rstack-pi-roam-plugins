// Which open pull requests need their owner: what GitHub says of all of them in one answer, and what of it is news. Plain
// functions; when GitHub is asked is `watch.ts`'s.

import type { Need, NeedWhy } from "./contract.ts";
import { type GithubRequest, graphql, integer, list, login, object, opSignal, text } from "./github.ts";

const DAY_MS = 86_400_000;
/** One an agent of a collie's opened is the collie's matter for so long. */
export const FLOCK_MS = DAY_MS;
/** What failed longer ago than this, or fell in conflict with nobody touching it for so long, was let be by everybody. */
export const LATE_MS = 7 * DAY_MS;

/** With 50 of each, a hundred times under what GitHub lets an account ask in an hour. */
const OPEN = `query {
	viewer { login }
	mine: search(query: "is:pr is:open archived:false author:@me sort:updated-desc", type: ISSUE, first: 50) { ...found }
	asked: search(query: "is:pr is:open archived:false review-requested:@me sort:updated-desc", type: ISSUE, first: 50) { ...found }
}
fragment found on SearchResultItemConnection { nodes { ... on PullRequest {
	number title createdAt updatedAt mergeable author { login } repository { nameWithOwner }
	latestOpinionatedReviews(first: 20) { nodes { state submittedAt } }
	timelineItems(itemTypes: [REVIEW_REQUESTED_EVENT], last: 1) { nodes { ... on ReviewRequestedEvent { createdAt } } }
	commits(last: 1) { nodes { commit { statusCheckRollup { state contexts(first: 100) { nodes {
		... on CheckRun { conclusion completedAt }
		... on StatusContext { state createdAt }
	} } } } } }
} } }`;

/** An open pull request as GitHub has it. Times are when each thing came to be; `null`: it isn't so. */
export type Standing = {
	readonly owner: string;
	readonly repo: string;
	readonly number: number;
	readonly title: string;
	/** This account opened it. */
	readonly mine: boolean;
	readonly updatedAt: number;
	readonly checks: number | null;
	readonly changes: number | null;
	readonly review: number | null;
	/** GitHub works it out when asked, and says `unknown` meanwhile; it never says since when. */
	readonly conflict: "yes" | "no" | "unknown";
};

const timeOf = (value: unknown): number | undefined => {
	const at = typeof value === "string" ? Date.parse(value) : Number.NaN;
	return Number.isNaN(at) ? undefined : at;
};
const rowsOf = (connection: unknown) =>
	list(object(connection).nodes).flatMap((row) => (row === null ? [] : [object(row)]));
const FAILED: readonly unknown[] = ["FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED", "CANCELLED"];

function standingOf(row: Record<string, unknown>, me: string, asked: boolean): Standing {
	const [owner = "", repo = ""] = text(object(row.repository).nameWithOwner).split("/");
	const [created, updatedAt] = [timeOf(row.createdAt) ?? 0, timeOf(row.updatedAt) ?? 0];
	const commit = rowsOf(row.commits)[0];
	const rollup = commit === undefined ? null : object(commit.commit).statusCheckRollup;
	const checks = () => {
		if (rollup == null || !FAILED.includes(object(rollup).state)) return null;
		const failed = rowsOf(object(rollup).contexts).filter((each) => FAILED.includes(each.conclusion ?? each.state));
		const times = failed.flatMap((each) => timeOf(each.completedAt ?? each.createdAt) ?? []);
		return times.length === 0 ? updatedAt : Math.min(...times);
	};
	const mine = login(row.author).toLowerCase() === me.toLowerCase();
	const changes = rowsOf(row.latestOpinionatedReviews)
		.filter(({ state }) => state === "CHANGES_REQUESTED")
		.map(({ submittedAt }) => timeOf(submittedAt) ?? updatedAt);
	return {
		...{ owner, repo, number: integer(row.number), title: text(row.title), mine, updatedAt },
		// Of somebody else's, only their asking is the person's matter.
		checks: mine ? checks() : null,
		changes: mine && changes.length > 0 ? Math.max(...changes) : null,
		review: asked ? (timeOf(rowsOf(row.timelineItems)[0]?.createdAt) ?? created) : null,
		conflict: !mine || row.mergeable === "MERGEABLE" ? "no" : row.mergeable === "CONFLICTING" ? "yes" : "unknown",
	};
}

export const keyOf = ({ owner, repo, number }: { owner: string; repo: string; number: number }) =>
	`${owner}/${repo}#${number}`.toLowerCase();

/** Every open pull request this account opened or was asked to review, with one request. */
export async function standings(request: GithubRequest, signal?: AbortSignal): Promise<Standing[]> {
	const data = await graphql(request, OPEN, {}, opSignal(signal));
	const me = login(data.viewer);
	const found = new Map<string, Standing>();
	for (const [rows, asked] of [
		[data.mine, false],
		[data.asked, true],
	] as const)
		for (const row of rowsOf(rows)) {
			// One this account may not read comes with nothing in it.
			if (!("number" in row)) continue;
			const one = standingOf(row, me, asked);
			found.set(keyOf(one), one);
		}
	return [...found.values()];
}

/**
 * What of `all` needs the person `now`. `conflicts`: since when each was seen in conflict. `flock`: those the agents of a
 * collie opened.
 */
export function needsOf(
	all: readonly Standing[],
	{
		conflicts,
		flock,
		now,
	}: { readonly conflicts: ReadonlyMap<string, number>; readonly flock: ReadonlySet<string>; readonly now: number },
): Need[] {
	return all.flatMap((one): Need[] => {
		const { owner, repo, number, title, mine, updatedAt } = one;
		const key = keyOf(one);
		const recent = (at: number | null | undefined) => (at != null && now - at < LATE_MS ? at : null);
		const since: readonly (readonly [NeedWhy, number | null])[] = [
			["review", one.review],
			["changes", one.changes],
			["conflict", recent(updatedAt) === null || one.conflict === "no" ? null : (conflicts.get(key) ?? null)],
			["checks", recent(one.checks)],
		];
		// Every agent works with the owner's account: somebody else's is no agent's.
		const wait = mine && flock.has(key) ? FLOCK_MS : 0;
		const why = since.flatMap(([each, at]) => (at === null || now - at < wait ? [] : [{ why: each, at: at + wait }]));
		if (why.length === 0) return [];
		const at = Math.max(...why.map((each) => each.at));
		return [{ owner, repo, number, title, why: why.map((each) => each.why), at }];
	});
}
