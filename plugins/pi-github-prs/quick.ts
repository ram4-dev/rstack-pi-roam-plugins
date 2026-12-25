// A pull request read with two requests at once instead of nine in three rounds: GraphQL for all but the diffs, REST
// for the diffs. Its answers are given in REST's shape, so both ways end in one reading. Anything that doesn't fit in
// one page (`"big"`), or that GitHub answers in part (`undefined`), is for the long way: it reads it, or says why not.
import type { Ref } from "./contract.ts";
import {
	GithubError,
	type GithubRequest,
	graphql,
	integer,
	list,
	object,
	type PrRecord,
	repoEndpoint,
	shaOf,
	text,
} from "./github.ts";

type Row = Record<string, unknown>;

export type QuickRead = {
	record: PrRecord;
	viewer: string;
	files: Row[];
	runs: Row[];
	statuses: Row[];
	talk: Row[];
	inline: Row[];
	reviews: Row[];
	threads: Map<number, { resolved: boolean; outdated: boolean }>;
};

const PAGE = 100;

const PULL = `query($owner: String!, $repo: String!, $number: Int!) {
	viewer { login }
	repository(owner: $owner, name: $repo) { nameWithOwner pullRequest(number: $number) {
		number title body state isDraft updatedAt changedFiles baseRefName baseRefOid headRefName headRefOid
		author { ...who }
		comments(first: 100) { pageInfo { hasNextPage } nodes { databaseId body url createdAt author { ...who } } }
		reviews(first: 100) { pageInfo { hasNextPage } nodes { databaseId body url state submittedAt author { ...who } } }
		reviewThreads(first: 100) { pageInfo { hasNextPage } nodes {
			isResolved isOutdated diffSide
			comments(first: 50) { pageInfo { hasNextPage } nodes {
				databaseId body url path line startLine outdated createdAt author { ...who }
			} }
		} }
		commits(last: 1) { nodes { commit { oid statusCheckRollup { contexts(first: 100) {
			pageInfo { hasNextPage }
			nodes {
				__typename
				... on CheckRun { name status conclusion detailsUrl url }
				... on StatusContext { context state targetUrl }
			}
		} } } } }
	} }
}
fragment who on Actor { __typename login }`;

/** Too much for one page: for the long way. */
class More extends Error {}

/** All of a connection's rows. */
function whole(connection: unknown): Row[] {
	const { nodes, pageInfo } = object(connection);
	if (object(pageInfo).hasNextPage !== false) throw new More();
	return list(nodes).map(object);
}

/** An account as REST names it: an app's with `[bot]`. */
function user(author: unknown): Row | null {
	if (author === null) return null;
	const { __typename, login } = object(author);
	const name = text(login);
	return { login: __typename === "Bot" && !name.endsWith("[bot]") ? `${name}[bot]` : name };
}

const small = (value: unknown) => (typeof value === "string" ? value.toLowerCase() : null);

/** Whether each file's own address says it is commit `sha`'s: files are asked for by PR number, not by commit. */
function areOf(files: readonly Row[], sha: string): boolean {
	// A removed file's address is of a commit that still had it.
	const there = files.filter(({ status }) => status !== "removed");
	return (
		there.length > 0 &&
		there.every(({ contents_url: url }) => {
			try {
				return new URL(text(url)).searchParams.get("ref")?.toLowerCase() === sha;
			} catch {
				return false;
			}
		})
	);
}

export async function quickly(
	request: GithubRequest,
	ref: Ref,
	signal: AbortSignal,
): Promise<QuickRead | "big" | undefined> {
	const repo = repoEndpoint(ref);
	// The other one goes with the one that failed.
	const over = new AbortController();
	const both = AbortSignal.any([signal, over.signal]);
	try {
		const [data, diffs] = await Promise.all([
			graphql(request, PULL, { ...ref }, both),
			request({ endpoint: `${repo}/pulls/${ref.number}/files?per_page=${PAGE}&page=1`, signal: both }),
		]);
		return diffs.hasNext ? "big" : readOf(ref, data, list(diffs.data).map(object));
	} catch (error) {
		if (signal.aborted || !(error instanceof GithubError || error instanceof More)) throw error;
		return error instanceof More ? "big" : undefined;
	} finally {
		over.abort();
	}
}

function readOf(ref: Ref, data: Row, files: Row[]): QuickRead | undefined {
	const repository = object(data.repository);
	const pr = object(repository.pullRequest);
	const sha = shaOf(pr.headRefOid);
	const commit = object(object(list(object(pr.commits).nodes)[0]).commit);
	// A renamed repository, a push between the two answers: the long way says it.
	if (
		text(repository.nameWithOwner).toLowerCase() !== `${ref.owner}/${ref.repo}`.toLowerCase() ||
		integer(pr.number) !== ref.number ||
		shaOf(commit.oid) !== sha ||
		integer(pr.changedFiles) !== files.length ||
		!areOf(files, sha) ||
		typeof pr.isDraft !== "boolean"
	)
		return undefined;
	const checks = commit.statusCheckRollup === null ? [] : whole(object(commit.statusCheckRollup).contexts);
	const threads: QuickRead["threads"] = new Map();
	const inline: Row[] = [];
	for (const thread of whole(pr.reviewThreads)) {
		const state = { resolved: thread.isResolved === true, outdated: thread.isOutdated === true };
		for (const row of whole(thread.comments)) {
			const id = integer(row.databaseId);
			threads.set(id, state);
			const lost = row.outdated === true;
			inline.push({
				...{ id, body: row.body, html_url: row.url, created_at: row.createdAt, user: user(row.author) },
				...{ path: row.path, side: thread.diffSide },
				line: lost ? null : row.line,
				start_line: row.startLine,
			});
		}
	}
	return {
		record: {
			title: text(pr.title),
			body: text(pr.body),
			author: text(user(pr.author)?.login ?? "Unknown"),
			state: text(pr.state).toLowerCase(),
			draft: pr.isDraft,
			base: text(pr.baseRefName),
			head: text(pr.headRefName),
			sha,
			baseSha: shaOf(pr.baseRefOid),
			updatedAt: text(pr.updatedAt),
			changedFiles: files.length,
		},
		viewer: text(object(data.viewer).login),
		files,
		runs: checks
			.filter(({ __typename }) => __typename === "CheckRun")
			.map((row) => ({
				...{ name: row.name, status: small(row.status), conclusion: small(row.conclusion) },
				...{ details_url: row.detailsUrl, html_url: row.url },
			})),
		statuses: checks
			.filter(({ __typename }) => __typename === "StatusContext")
			.map((row) => ({ context: row.context, state: small(row.state), target_url: row.targetUrl })),
		talk: whole(pr.comments).map((row) => ({
			...{ id: row.databaseId, body: row.body, html_url: row.url, created_at: row.createdAt },
			user: user(row.author),
		})),
		inline,
		reviews: whole(pr.reviews).map((row) => ({
			...{ id: row.databaseId, body: row.body, html_url: row.url, state: row.state },
			...{ submitted_at: row.submittedAt, user: user(row.author) },
		})),
		threads,
	};
}
