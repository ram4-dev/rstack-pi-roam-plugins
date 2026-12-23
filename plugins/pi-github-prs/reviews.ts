// A PR's review as people and agents write it: drafts on lines of the diff, then all of them in one GitHub review. The
// page and the agents' tools go through these same functions, so a line, a commit and an answer that never came are
// treated the same for both. `who` always comes from the caller's principal, never from what it says.

import {
	type Context,
	type Ctx,
	epochNow,
	type PiRoamPrincipal,
	type Reference,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import {
	BODY_MAX,
	type Draft,
	type Ref,
	type ReviewEvent,
	type Submission,
	type Submitted,
	type Who,
	writerKey,
} from "./contract.ts";
import { quoteOf, type Range, relocate } from "./diff.ts";
import {
	GithubError,
	type GithubRequest,
	graphql,
	integer,
	list,
	login,
	markOf,
	object,
	opSignal,
	type PrRecord,
	pages,
	prRecord,
	repoEndpoint,
	safeUrl,
	sameDiff,
	text,
	validPath,
} from "./github.ts";
import { say } from "./messages.ts";
import type { ReviewStore, SentReview } from "./store.ts";

type Store = Reference<typeof ReviewStore>;
type In = { readonly store: Store; readonly ref: Ref; readonly ctx: Ctx<PiRoamPrincipal> };

/** The PR's key in the store: GitHub's owners and repositories ignore case. */
export const prKey = ({ owner, repo, number }: Ref) => `${owner}/${repo}#${number}`.toLowerCase();

/** How long a write to GitHub may take, and how long after its lost answer it may still land. */
const WRITE_MS = 25_000;
const SETTLE_MS = 10_000;
/** A submission still `sending` after this was cut by a restart: its answer won't come. */
const SENDING_MS = 60_000;

const RECENT = `query($owner: String!, $repo: String!, $number: Int!) {
	repository(owner: $owner, name: $repo) { pullRequest(number: $number) {
		reviews(last: 100) { nodes { url body viewerDidAuthor } }
	} }
}`;

export type Reviews = ReturnType<typeof reviews>;

export function reviews(request: GithubRequest, { settleMs = SETTLE_MS }: { settleMs?: number } = {}) {
	/** The PR now, and its files' patches by path. */
	async function diffNow(ref: Ref, context: Context) {
		const signal = opSignal(context.abortSignal);
		const pull = `${repoEndpoint(ref)}/pulls/${ref.number}`;
		const pr = await prRecord(request, ref, pull, signal);
		const rows = await pages(request, `${pull}/files`, signal, "files", [], {
			expected: pr.changedFiles,
		});
		// Files are read by PR number, not commit: the PR must be the same after.
		const same = async () => sameDiff(pr, await prRecord(request, ref, pull, opSignal(context.abortSignal)));
		if (!(await same())) throw new GithubError(say("changedMeanwhile"));
		const patches = new Map<string, string>();
		for (const row of rows.map(object)) if (typeof row.patch === "string") patches.set(text(row.filename), row.patch);
		return { pr, patches, pull, same };
	}

	/** Checks `range` on commit `sha`, which must be the PR's HEAD; answers its lines' text. */
	async function anchored(ref: Ref, range: Range, sha: string, context: Context): Promise<string[]> {
		if (!validPath(range.path) || range.startLine > range.line) throw new GithubError(say("linesInvalid"));
		const { pr, patches } = await diffNow(ref, context);
		if (pr.sha !== sha.toLowerCase()) throw headMoved(sha, pr.sha);
		return quoteAt(patches, range);
	}

	const own = async ({ store, ref, ctx }: In, who: Who, draft: string): Promise<Draft> => {
		const found = (await store.listDrafts({ pr: prKey(ref) }, ctx)).find((each) => each.draft === draft);
		if (found === undefined || writerKey(found.who) !== writerKey(who)) throw new GithubError(say("draftGone"));
		return found;
	};

	/** Looks on GitHub for `submission`, whose answer never came; ends it either way. */
	async function settle({ store, ref, ctx }: In, { submission, state, at }: Submission) {
		const pr = prKey(ref);
		const age = epochNow() - at;
		if (state === "sending" && age < SENDING_MS) throw new GithubError(say("stillSending"));
		// A request `gh` gave up on may still land a moment later: "not there" counts only after that.
		if (state === "uncertain" && age < settleMs) await new Promise((done) => setTimeout(done, settleMs - age));
		const data = await graphql(request, RECENT, { ...ref }, opSignal(ctx.abortSignal));
		const nodes = list(object(object(object(data.repository).pullRequest).reviews).nodes).map(object);
		const mine = nodes.find((node) => node.viewerDidAuthor === true && text(node.body).includes(markOf(submission)));
		if (mine === undefined) {
			await store.undo({ pr, submission }, ctx);
			return { arrived: false, url: "" };
		}
		const url = safeUrl(mine.url, true);
		await store.sent({ pr, submission, url }, ctx);
		return { arrived: true, url };
	}

	return {
		/** The PR's head commit now. */
		async head(ref: Ref, context: Context) {
			const pull = `${repoEndpoint(ref)}/pulls/${ref.number}`;
			return (await prRecord(request, ref, pull, opSignal(context.abortSignal))).sha;
		},

		async add({ store, ref, ctx }: In, who: Who, args: { range: Range; sha: string; body: string }) {
			const quote = await anchored(ref, args.range, args.sha, ctx);
			const draft: Draft = {
				draft: uuidv7(),
				who,
				...args.range,
				body: bodyOf(args.body),
				sha: args.sha.toLowerCase(),
				quote,
				at: epochNow(),
				submission: "",
			};
			await store.put({ pr: prKey(ref), draft }, ctx);
			return { draft: draft.draft };
		},

		async edit(
			at: In,
			who: Who,
			{ draft, body, to }: { draft: string; body?: string; to?: { range: Range; sha: string } },
		) {
			const before = await own(at, who, draft);
			const after: Draft = {
				...before,
				...(body === undefined ? {} : { body: bodyOf(body) }),
				...(to === undefined
					? {}
					: {
							...to.range,
							sha: to.sha.toLowerCase(),
							quote: await anchored(at.ref, to.range, to.sha, at.ctx),
						}),
			};
			if (!(await at.store.put({ pr: prKey(at.ref), draft: after }, at.ctx))) throw beingSent();
		},

		/** Removes the writer's own draft; a person also removes what an agent left. */
		async remove(at: In, who: Who, draft: string) {
			const pr = prKey(at.ref);
			const found = (await at.store.listDrafts({ pr }, at.ctx)).find((each) => each.draft === draft);
			if (found === undefined) return;
			if (writerKey(found.who) !== writerKey(who) && !(who.kind === "person" && found.who.kind === "agent"))
				throw new GithubError(say("draftNotYours"));
			if (!(await at.store.remove({ pr, draft }, at.ctx))) throw beingSent();
		},

		async moveUp(at: In, who: Who, sha: string) {
			const pr = prKey(at.ref);
			const now = await diffNow(at.ref, at.ctx);
			if (now.pr.sha !== sha.toLowerCase()) throw headMoved(sha, now.pr.sha);
			let [moved, left] = [0, 0];
			for (const draft of await at.store.listDrafts({ pr }, at.ctx)) {
				if (writerKey(draft.who) !== writerKey(who) || draft.sha === now.pr.sha) continue;
				const patch = now.patches.get(draft.path);
				const to = patch === undefined ? undefined : relocate(patch, draft, draft.quote);
				if (to !== undefined && (await at.store.put({ pr, draft: { ...draft, ...to, sha: now.pr.sha } }, at.ctx)))
					moved++;
				else left++;
			}
			return { moved, left };
		},

		/**
		 * Sends `drafts` in one review, once. Agents only ever comment. Run it on a context of the server's own: a page
		 * closed meanwhile must not stop it between GitHub's answer and the store.
		 */
		async submit(
			at: In,
			who: Who,
			{
				requestId,
				sha,
				drafts: chosen,
				event,
				body,
			}: { requestId: string; sha: string; drafts: readonly string[]; event: ReviewEvent; body: string },
		): Promise<Submitted> {
			const { store, ref, ctx } = at;
			const pr = prKey(ref);
			if (who.kind === "agent" && event !== "COMMENT") throw new GithubError(say("agentOnlyComments"));
			for (const { submission, body: before, comments } of await store.listSubmissions({ pr }, ctx)) {
				const same = submission.submission === requestId;
				if (same && submission.state === "sent") return submittedOf(submission);
				if (submission.state === "sent" || writerKey(submission.who) !== writerKey(who)) continue;
				const { arrived, url } = await settle(at, submission);
				if (arrived) {
					const asked = chosen.every((id) => comments.some(({ draft }) => draft === id));
					if (same || (asked && event === submission.event && body.trim() === before))
						return { ...submittedOf(submission), url };
					// It was another review: sending what is left is for the writer to decide.
					throw new GithubError(say("lastArrived", url));
				}
			}
			const now = await diffNow(ref, ctx);
			if (now.pr.sha !== sha.toLowerCase()) throw headMoved(sha, now.pr.sha);
			const mine = (await store.listDrafts({ pr }, ctx)).filter((each) => writerKey(each.who) === writerKey(who));
			const drafts = [...new Set(chosen)].map((id) => {
				const draft = mine.find((each) => each.draft === id);
				if (draft === undefined) throw new GithubError(say("draftsGone"));
				if (draft.submission !== "") throw beingSent();
				if (draft.sha !== now.pr.sha)
					throw new GithubError(
						say("draftOutdated", draft.path, linesOf(draft), draft.side, draft.sha.slice(0, 7)),
					);
				quoteAt(now.patches, draft);
				return draft;
			});
			const summary = body.trim();
			if (summary.length > BODY_MAX) throw new GithubError(say("summaryTooLong"));
			if (event !== "APPROVE" && drafts.length === 0 && summary === "") throw new GithubError(say("nothingToSend"));
			if (event !== "COMMENT") await notOwn(now.pr, ctx);
			const submission: Submission = {
				submission: requestId,
				who,
				event,
				sha: now.pr.sha,
				state: "sending",
				count: drafts.length,
				url: "",
				at: epochNow(),
			};
			const comments = drafts.map(({ draft, path, side, startLine, line, body, quote }) => ({
				draft,
				path,
				side,
				startLine,
				line,
				body,
				quote,
			}));
			if (!(await now.same())) throw new GithubError(say("changedNothingSent"));
			if (!(await store.begin({ pr, review: { submission, body: summary, comments } }, ctx))) throw beingSent();
			let url: string;
			try {
				const reply = await request({
					endpoint: `${now.pull}/reviews`,
					signal: AbortSignal.timeout(WRITE_MS + 5_000),
					timeout: WRITE_MS,
					body: {
						commit_id: now.pr.sha,
						event,
						body: [agentLine(who), summary, markOf(requestId)].filter((part) => part !== "").join("\n\n"),
						comments: comments.map(({ path, side, startLine, line, body }) => ({
							path,
							side,
							line,
							body,
							...(startLine === line ? {} : { start_line: startLine, start_side: side }),
						})),
					},
				});
				const row = object(reply.data);
				integer(row.id);
				url = safeUrl(row.html_url, true);
			} catch (error) {
				// GitHub answered no: nothing is there. Any other failure may hide a review that landed.
				if (
					error instanceof GithubError &&
					error.status !== undefined &&
					error.status >= 400 &&
					error.status < 500
				) {
					await store.undo({ pr, submission: requestId }, ctx);
					throw error.said === ""
						? new GithubError(say("reviewRefusedQuietly"), { more: [error.text] })
						: new GithubError(say("reviewRefused", error.said));
				}
				await store.uncertain({ pr, submission: requestId }, ctx);
				throw new GithubError(say("reviewUnconfirmed"));
			}
			await store.sent({ pr, submission: requestId, url }, ctx);
			return { submission: requestId, url, sent: drafts.length };
		},

		async check(at: In, submission: string) {
			const pr = prKey(at.ref);
			const found = (await at.store.listSubmissions({ pr }, at.ctx)).find(
				(each) => each.submission.submission === submission,
			);
			if (found === undefined) return { arrived: false, url: "" };
			if (found.submission.state === "sent") return { arrived: true, url: found.submission.url };
			return settle(at, found.submission);
		},

		async sentReview({ store, ref, ctx }: In, submission: string): Promise<SentReview> {
			const found = (await store.listSubmissions({ pr: prKey(ref) }, ctx)).find(
				(each) => each.submission.submission === submission && each.submission.state === "sent",
			);
			if (found === undefined) throw new GithubError(say("reviewUnknown"));
			return found;
		},
	};

	/** GitHub takes no approval or change request on one's own PR. */
	async function notOwn(pr: PrRecord, context: Context) {
		const { data } = await request({ endpoint: "user", signal: opSignal(context.abortSignal) });
		if (login(data).toLowerCase() === pr.author.toLowerCase()) throw new GithubError(say("ownVerdict"));
	}
}

function quoteAt(patches: ReadonlyMap<string, string>, range: Range): string[] {
	const patch = patches.get(range.path);
	const quote = patch === undefined ? undefined : quoteOf(patch, range);
	if (quote === undefined) throw new GithubError(say("linesRefused", range.path, linesOf(range), range.side));
	return quote;
}

function linesOf({ startLine, line }: Range) {
	return startLine === line ? String(line) : `${startLine}-${line}`;
}

function bodyOf(body: string) {
	if (!body.trim() || body.length > BODY_MAX || body.includes("\0")) throw new GithubError(say("commentInvalid"));
	return body.trim();
}

/** What a review an agent wrote says of itself: on GitHub it shows the owner's account. */
export function agentLine(who: Who): string {
	if (who.kind === "person") return "";
	const name = who.name.replace(/[`\s]+/g, " ").trim();
	return `🤖 *Written by an agent, not by the owner of this account.* Pi session: \`${name || "unnamed"}\` (\`${who.session}\`)`;
}

const submittedOf = ({ submission, url, count }: Submission): Submitted => ({ submission, url, sent: count });

function headMoved(from: string, to: string) {
	return new GithubError(say("headMoved", from.slice(0, 7), to.slice(0, 7)));
}

function beingSent() {
	return new GithubError(say("draftBeingSent"));
}
