// Merging a PR without ever using a bypass. The account of `gh` is often an administrator's, and GitHub's usual merges
// (`PUT /pulls/{n}/merge`, GraphQL's `mergePullRequest`) skip, without a word, rules the caller may bypass. So:
//
// - The merge is `PUT /pulls/{n}/merge-async` with `bypass_rules: false`, the one GitHub documents as not bypassing
//   "repository rules that the authenticated actor is permitted to bypass", pinned to the commit the person saw.
//   There is no other way out: where it is not available, nothing is merged.
// - That is not all: an actor `exempt` from a ruleset has its rules not run at all, and the documentation names only
//   repository rules, not classic branch protection. So the rules are read and checked here first, again right before
//   the merge, and a rule that can't be checked here for an exempt account stops it.
//
// https://docs.github.com/en/rest/pulls/pulls#merge-a-pull-request-asynchronously
// https://docs.github.com/en/rest/repos/rules (`bypass_mode`, `current_user_can_bypass`, rules for a branch)

import type { MessageData } from "@earendil-works/pi-roam/v1";
import type { MergeArgs, Merged, MergeMethod, Readiness, Ref } from "./contract.ts";
import {
	GithubError,
	type GithubRequest,
	graphql,
	integer,
	list,
	login,
	object,
	opSignal,
	repoEndpoint,
	shaOf,
	shapeError,
	text,
} from "./github.ts";
import { say } from "./messages.ts";

const READINESS = `query($owner: String!, $repo: String!, $number: Int!) {
	viewer { login }
	repository(owner: $owner, name: $repo) {
		isArchived viewerPermission mergeCommitAllowed squashMergeAllowed rebaseMergeAllowed deleteBranchOnMerge
		pullRequest(number: $number) {
			title state isDraft baseRefName headRefName headRefOid mergeable mergeStateStatus reviewDecision
			isMergeQueueEnabled isInMergeQueue viewerCanMergeAsAdmin
			mergeQueue { configuration { mergeMethod } }
			autoMergeRequest { enabledAt }
			baseRef { target { oid } branchProtectionRule {
				requiresApprovingReviews requiredApprovingReviewCount requiresStatusChecks requiresStrictStatusChecks
				requiredStatusCheckContexts requiresConversationResolution requiresLinearHistory lockBranch
			} }
			latestOpinionatedReviews(first: 100, writersOnly: true) { nodes { state author { login } } }
			reviewThreads(first: 100) { pageInfo { hasNextPage } nodes { isResolved } }
			commits(last: 1) { nodes { commit { oid statusCheckRollup { contexts(first: 100) {
				pageInfo { hasNextPage }
				nodes {
					__typename
					... on CheckRun { name status conclusion isRequired(pullRequestNumber: $number) checkSuite { app { databaseId } } }
					... on StatusContext { context state isRequired(pullRequestNumber: $number) }
				}
			} } } } }
		}
	}
}`;

const DRAFT = `query($owner: String!, $repo: String!, $number: Int!) {
	repository(owner: $owner, name: $repo) { pullRequest(number: $number) { id state isDraft } }
}`;
/** REST has no way to do it. */
const READY = `mutation($id: ID!) {
	markPullRequestReadyForReview(input: { pullRequestId: $id }) { pullRequest { isDraft } }
}`;

/** Rules a merge of a PR doesn't touch, and those checked below. */
const HARMLESS = new Set(["creation", "deletion", "non_fast_forward", "copilot_code_review", "tag_name_pattern"]);
const CHECKED = new Set(["pull_request", "required_status_checks", "required_linear_history", "merge_queue", "update"]);

type State = "passed" | "failed" | "pending";
type Check = { name: string; state: State; required: boolean; app: number | null };
/** What the base branch asks of a PR, its rulesets and its classic protection together. */
type Needs = {
	approvals: number;
	checks: { name: string; app: number | null }[];
	upToDate: boolean;
	resolved: boolean;
	methods: Set<MergeMethod>;
	closed: boolean;
	/** Rules that can't be checked here and that GitHub won't check for this account. */
	unchecked: string[];
	queue: boolean;
};

export function merging(request: GithubRequest, { pollMs = 1_500, polls = 16 } = {}) {
	async function rulesOf(ref: Ref, base: string, signal: AbortSignal, needs: Needs) {
		const repo = repoEndpoint(ref);
		let rules: Record<string, unknown>[];
		try {
			const branch = base.split("/").map(encodeURIComponent).join("/");
			const { data, hasNext } = await request({ endpoint: `${repo}/rules/branches/${branch}?per_page=100`, signal });
			if (hasNext) throw new GithubError(say("rulesTooMany"));
			rules = list(data).map(object);
		} catch (error) {
			// A private repository of a free plan has no rules to read, and GitHub says so with a refusal.
			if (error instanceof GithubError && error.status === 403 && /upgrade to/i.test(error.said)) return;
			throw error;
		}
		const exempt = new Map<number, boolean>();
		for (const rule of rules) {
			const type = text(rule.type);
			const parameters = (rule.parameters ?? {}) as Record<string, unknown>;
			if (type === "merge_queue") needs.queue = true;
			else if (type === "update") needs.closed = true;
			else if (type === "required_linear_history") needs.methods.delete("merge");
			else if (type === "pull_request") {
				needs.approvals = Math.max(needs.approvals, integer(parameters.required_approving_review_count));
				needs.resolved ||= parameters.required_review_thread_resolution === true;
				if (Array.isArray(parameters.allowed_merge_methods))
					for (const method of [...needs.methods])
						if (!parameters.allowed_merge_methods.includes(method)) needs.methods.delete(method);
			} else if (type === "required_status_checks") {
				needs.upToDate ||= parameters.strict_required_status_checks_policy === true;
				for (const check of list(parameters.required_status_checks).map(object))
					needs.checks.push({
						name: text(check.context),
						app: typeof check.integration_id === "number" ? check.integration_id : null,
					});
			}
			if (HARMLESS.has(type) || CHECKED.has(type)) continue;
			const id = integer(rule.ruleset_id);
			if (!exempt.has(id)) exempt.set(id, await isExempt(repo, id, signal));
			if (exempt.get(id)) needs.unchecked.push(type.replaceAll("_", " "));
		}
	}

	/** Whether this account's merges skip ruleset `id` altogether; also when GitHub won't say. */
	async function isExempt(repo: string, id: number, signal: AbortSignal) {
		try {
			const { data } = await request({ endpoint: `${repo}/rulesets/${id}`, signal });
			const mode = object(data).current_user_can_bypass;
			return mode === undefined || mode === "exempt";
		} catch (error) {
			if (error instanceof GithubError && error.status !== undefined && !signal.aborted) return true;
			throw error;
		}
	}

	async function readiness(ref: Ref, callerSignal?: AbortSignal): Promise<Readiness> {
		const repoPath = repoEndpoint(ref);
		const signal = opSignal(callerSignal);
		const data = await graphql(request, READINESS, { ...ref }, signal);
		const repo = object(data.repository);
		const pr = object(repo.pullRequest);
		const base = text(pr.baseRefName);
		const sha = shaOf(pr.headRefOid);
		const state = ({ OPEN: "open", CLOSED: "closed", MERGED: "merged" } as const)[text(pr.state)];
		if (state === undefined) throw shapeError();
		const needs: Needs = {
			approvals: 0,
			checks: [],
			upToDate: false,
			resolved: false,
			methods: new Set([
				...(repo.mergeCommitAllowed === true ? (["merge"] as const) : []),
				...(repo.squashMergeAllowed === true ? (["squash"] as const) : []),
				...(repo.rebaseMergeAllowed === true ? (["rebase"] as const) : []),
			]),
			closed: false,
			unchecked: [],
			queue: pr.isMergeQueueEnabled === true,
		};
		const baseRef = pr.baseRef === null ? null : object(pr.baseRef);
		if (state === "open") {
			await rulesOf(ref, base, signal, needs);
			if (baseRef?.branchProtectionRule != null) protect(object(baseRef.branchProtectionRule), needs);
		}

		const last = object(list(object(pr.commits).nodes)[0]);
		const commit = object(last.commit);
		const rollup = commit.statusCheckRollup === null ? null : object(object(commit.statusCheckRollup).contexts);
		const checks = rollup === null ? [] : list(rollup.nodes).map(object).map(checkOf);
		const wanted = [
			...needs.checks,
			...checks.filter(({ required, name }) => required && !needs.checks.some((each) => each.name === name)),
		];
		const required = [...new Map(wanted.map((each) => [`${each.name}\n${each.app}`, each])).values()].map((want) => ({
			name: want.name,
			state: stateOf(
				checks.filter(
					({ name, app }) => name === want.name && (want.app === null || app === null || app === want.app),
				),
			),
		}));
		const threads = object(pr.reviewThreads);
		const unresolved = list(threads.nodes).filter((each) => object(each).isResolved !== true).length;
		const opinions = list(object(pr.latestOpinionatedReviews).nodes).map(object);
		const by = (kind: string) => opinions.filter((each) => each.state === kind).map((each) => login(each.author));
		const [approvals, changesRequestedBy] = [by("APPROVED").length, by("CHANGES_REQUESTED")];
		const merge = text(pr.mergeStateStatus);
		const conflicts =
			pr.mergeable === "CONFLICTING" || merge === "DIRTY"
				? "conflicts"
				: pr.mergeable === "MERGEABLE"
					? "none"
					: "unknown";

		const blockers: MessageData[] = [];
		const notes: MessageData[] = [];
		const block = (when: boolean, why: MessageData) => {
			if (when) blockers.push(why);
		};
		const count = (kind: State) => checks.filter((each) => each.state === kind).length;
		if (state !== "open") blockers.push(say(state === "merged" ? "blockMerged" : "blockClosed"));
		else {
			const decision = pr.reviewDecision;
			const reviewNeeded = needs.approvals > 0 || decision === "REVIEW_REQUIRED";
			block(repo.isArchived === true, say("blockArchived"));
			block(
				!["ADMIN", "MAINTAIN", "WRITE"].includes(String(repo.viewerPermission)),
				say("blockPermission", login(data.viewer)),
			);
			block(shaOf(commit.oid) !== sha, say("blockReading"));
			block(pr.isDraft === true, say("blockDraft"));
			block(conflicts === "conflicts", say("blockConflicts", base));
			block(conflicts === "unknown" || (merge === "UNKNOWN" && conflicts === "none"), say("blockUnknown"));
			for (const { name, state } of required) block(state !== "passed", say("blockCheck", name, state));
			block(rollup !== null && object(rollup.pageInfo).hasNextPage === true, say("blockManyChecks"));
			block(reviewNeeded && changesRequestedBy.length > 0, say("blockChanges", changesRequestedBy.join(", ")));
			block(
				reviewNeeded && changesRequestedBy.length === 0 && (decision !== "APPROVED" || approvals < needs.approvals),
				say("blockReview", approvals, Math.max(needs.approvals, 1)),
			);
			block(
				needs.resolved && (unresolved > 0 || object(threads.pageInfo).hasNextPage === true),
				say("blockConversations", unresolved),
			);
			block(needs.closed, say("blockBypass", base));
			block(needs.unchecked.length > 0, say("blockExempt", [...new Set(needs.unchecked)].join(", ")));
			if (needs.upToDate && merge !== "BEHIND" && baseRef !== null && !needs.queue) {
				const compare = `${repoPath}/compare/${shaOf(object(baseRef.target).oid)}...${sha}?per_page=1`;
				const behind = integer(object((await request({ endpoint: compare, signal })).data).behind_by);
				block(behind > 0, say("blockBehind", base));
			}
			block(merge === "BEHIND", say("blockBehind", base));
			block(pr.isInMergeQueue === true, say("blockQueued"));
			block(!needs.queue && needs.methods.size === 0, say("blockNoMethod"));
			// GitHub's own word stands, also where nothing above explains it.
			block(blockers.length === 0 && !["CLEAN", "HAS_HOOKS", "UNSTABLE"].includes(merge), say("blockUnexplained"));
			const optional = (kind: State) =>
				checks
					.filter((each) => each.state === kind && !required.some(({ name }) => name === each.name))
					.map(({ name }) => name);
			if (optional("failed").length > 0) notes.push(say("noteFailed", optional("failed").join(", ")));
			if (optional("pending").length > 0) notes.push(say("noteRunning", optional("pending").join(", ")));
			if (!reviewNeeded && changesRequestedBy.length > 0)
				notes.push(say("noteChanges", changesRequestedBy.join(", ")));
			if (!needs.resolved && unresolved > 0) notes.push(say("noteConversations", unresolved));
			if (repo.deleteBranchOnMerge === true) notes.push(say("noteDeletes"));
			if (pr.autoMergeRequest !== null) notes.push(say("noteAuto"));
		}
		const queueMethod = pr.mergeQueue == null ? null : object(pr.mergeQueue).configuration;
		return {
			title: text(pr.title),
			base,
			head: text(pr.headRefName),
			sha,
			state,
			draft: pr.isDraft === true,
			conflicts,
			checks: { passed: count("passed"), failed: count("failed"), pending: count("pending"), required },
			reviews: { approvals, required: needs.approvals, changesRequestedBy, unresolvedThreads: unresolved },
			queue: needs.queue
				? {
						method: queueMethod == null ? null : methodOf(object(queueMethod).mergeMethod),
						entered: pr.isInMergeQueue === true,
					}
				: null,
			methods: [...needs.methods],
			blockers,
			notes,
		};
	}

	return {
		readiness,

		/** Takes the PR out of draft. Nothing is written when it is out already: a second press, someone else's. */
		async markReady(ref: Ref): Promise<null> {
			repoEndpoint(ref);
			const data = await graphql(request, DRAFT, { ...ref }, opSignal());
			const pr = object(object(data.repository).pullRequest);
			if (pr.state !== "OPEN") throw new GithubError(say("notReadyClosed"));
			if (pr.isDraft !== true) return null;
			let after: Record<string, unknown>;
			try {
				after = await graphql(request, READY, { id: text(pr.id) }, opSignal());
			} catch (error) {
				if (!(error instanceof GithubError) || error.status === undefined || error.status >= 500)
					throw new GithubError(say("readyUnconfirmed"));
				throw error.said === ""
					? new GithubError(say("notReady"), { more: [error.text] })
					: new GithubError(say("notReadySaid", error.said));
			}
			if (object(object(after.markPullRequestReadyForReview).pullRequest).isDraft !== false)
				throw new GithubError(say("readyUnconfirmed"));
			return null;
		},

		/** Run it on a context of the server's own: a page closed meanwhile must not lose GitHub's answer. */
		async merge({ pr: ref, sha, base, how }: MergeArgs): Promise<Merged> {
			const now = await readiness(ref);
			if (now.sha !== sha.toLowerCase())
				throw new GithubError(say("notMergedHead", sha.slice(0, 7), now.sha.slice(0, 7)));
			if (now.base !== base) throw new GithubError(say("notMergedBase", now.base, base));
			if (now.blockers.length > 0) throw new GithubError(say("notMerged"), { more: now.blockers });
			if ((now.queue !== null) !== (how.kind === "queue"))
				throw new GithubError(say("notMergedQueue", base, now.queue !== null));
			if (how.kind === "merge" && !now.methods.includes(how.method)) throw new GithubError(say("notMergedMethod"));
			const endpoint = `${repoEndpoint(ref)}/pulls/${ref.number}/merge-async`;
			const mine = (data: unknown) => {
				const { uuid, expected_head_sha, bypass_rules } = object(object(data).details);
				if (typeof uuid !== "string" || typeof expected_head_sha !== "string") throw unconfirmed();
				if (bypass_rules === true || expected_head_sha.toLowerCase() !== now.sha)
					throw new GithubError(say("otherMerge"));
				return uuid;
			};
			let data: unknown;
			try {
				({ data } = await request({
					endpoint,
					method: "PUT",
					signal: AbortSignal.timeout(30_000),
					timeout: 25_000,
					body: {
						sha: now.sha,
						bypass_rules: false,
						...(how.kind === "queue"
							? { merge_action: "merge_queue" }
							: { merge_action: "direct_merge", merge_method: how.method }),
					},
				}));
			} catch (error) {
				if (!(error instanceof GithubError) || error.status === undefined || error.status >= 500)
					throw unconfirmed();
				// A merge asked for before (a second press, a lost answer): follow that one.
				if (error.status === 409 && object(error.data).details !== undefined) data = error.data;
				else if (error.status === 404) throw new GithubError(say("notMergedOffer"));
				else
					throw error.said === ""
						? new GithubError(say("notMerged"), { more: [error.text] })
						: new GithubError(say("notMergedSaid", error.said));
			}
			const over = ended(data);
			if (over !== undefined) return over;
			const uuid = mine(data);
			for (let poll = 0; poll < polls; poll++) {
				await new Promise((done) => setTimeout(done, pollMs));
				let look: unknown;
				try {
					const signal = AbortSignal.timeout(10_000);
					look = (await request({ endpoint: `${endpoint}/${encodeURIComponent(uuid)}`, signal })).data;
				} catch {
					continue; // A look that failed says nothing of the merge: look again.
				}
				const over = ended(look);
				if (over !== undefined) return over;
			}
			return { kind: "pending", sha: "" };
		},
	};
}

/** The end of an asynchronous merge; none while it is pending. A failed one throws. */
function ended(data: unknown): Merged | undefined {
	const { status, details } = object(data);
	const said = object(details ?? {});
	if (status === "merged") return { kind: "merged", sha: typeof said.sha === "string" ? said.sha : "" };
	if (status === "enqueued") return { kind: "queued", sha: "" };
	if (status === "failed")
		throw new GithubError(say("notMergedSaid", String(said.message ?? "it failed").slice(0, 400)));
	if (status !== "pending") throw unconfirmed();
	return undefined;
}

function unconfirmed() {
	return new GithubError(say("mergeUnconfirmed"));
}

/** Adds what the classic protection of the base branch asks (only an administrator's account reads it). */
function protect(rule: Record<string, unknown>, needs: Needs) {
	if (rule.requiresApprovingReviews === true)
		needs.approvals = Math.max(needs.approvals, integer(rule.requiredApprovingReviewCount ?? 1));
	if (rule.requiresStatusChecks === true) {
		for (const name of list(rule.requiredStatusCheckContexts ?? []))
			needs.checks.push({ name: text(name), app: null });
		needs.upToDate ||= rule.requiresStrictStatusChecks === true;
	}
	needs.resolved ||= rule.requiresConversationResolution === true;
	if (rule.requiresLinearHistory === true) needs.methods.delete("merge");
	needs.closed ||= rule.lockBranch === true;
}

function checkOf(node: Record<string, unknown>): Check {
	const required = node.isRequired === true;
	if (node.__typename === "StatusContext") {
		const state =
			node.state === "SUCCESS"
				? "passed"
				: ["PENDING", "EXPECTED"].includes(String(node.state))
					? "pending"
					: "failed";
		return { name: text(node.context), state, required, app: null };
	}
	const state =
		node.status !== "COMPLETED"
			? "pending"
			: ["SUCCESS", "NEUTRAL", "SKIPPED"].includes(String(node.conclusion))
				? "passed"
				: "failed";
	const app = (node.checkSuite as { app?: { databaseId?: unknown } | null } | null)?.app?.databaseId;
	return { name: text(node.name), state, required, app: typeof app === "number" ? app : null };
}

/** Where a required check stands over its runs: the worst of them. */
function stateOf(runs: readonly Check[]): State | "missing" {
	if (runs.length === 0) return "missing";
	return (["failed", "pending"] as const).find((state) => runs.some((run) => run.state === state)) ?? "passed";
}

function methodOf(value: unknown): MergeMethod | null {
	return ({ MERGE: "merge", SQUASH: "squash", REBASE: "rebase" } as const)[String(value)] ?? null;
}
