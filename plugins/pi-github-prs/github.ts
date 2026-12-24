import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { delimiter } from "node:path";
import type { MessageData } from "@earendil-works/pi-roam/v1";
import type { PublishArgs, Recent, Ref, Snapshot } from "./contract.ts";
import { quoteOf } from "./diff.ts";
import { english, say, type What } from "./messages.ts";
import { quickly } from "./quick.ts";

const PAGE_SIZE = 30;
const MAX_PAGES = 4;
const PATCH_BUDGET = 220_000;
const COMMENT_BUDGET = 200_000;
const SHA = /^[0-9a-f]{40}$/i;
/** How long one read of `gh` may take, and all of a load's together: past them the person is told, and may retry. */
const READ_MS = 12_000;
const LOAD_MS = 40_000;
/** The most open pull requests listed. */
const RECENT_MAX = 30;

/**
 * A failure in words a person may read: `text`, which the page writes in their language, and `more` after it; `message`
 * is both in English. `status` is GitHub's answer: none when it never came (a write may have landed).
 */
export class GithubError extends Error {
	readonly text: MessageData;
	readonly more: readonly MessageData[];
	readonly status: number | undefined;
	/** GitHub's own short explanation, and its answer for the caller to read: neither is in `message`. */
	readonly said: string;
	readonly data: unknown;
	constructor(
		text: MessageData,
		answer: { status?: number; said?: string; data?: unknown; more?: readonly MessageData[] } = {},
	) {
		super([text, ...(answer.more ?? [])].map(english).join(" "));
		this.text = text;
		this.more = answer.more ?? [];
		this.status = answer.status;
		this.said = answer.said ?? "";
		this.data = answer.data;
	}
}

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
type Request = {
	endpoint: string;
	signal: AbortSignal;
	/** GET without a body, else POST. */
	method?: "PUT";
	body?: Record<string, Json>;
	/** How long `gh` may take. */
	timeout?: number;
};
type Reply = { data: unknown; hasNext: boolean };
export type GithubRequest = (request: Request) => Promise<Reply>;

/** Invoke the locally signed-in CLI without inheriting token overrides, debug flags or repository context. */
export const requestGithub: GithubRequest = ({ endpoint, signal, method, body, timeout = READ_MS }) => {
	const args = [
		"api",
		"--hostname",
		"github.com",
		"--method",
		method ?? (body ? "POST" : "GET"),
		"--include",
		"-H",
		"Accept: application/vnd.github+json",
		"-H",
		"X-GitHub-Api-Version: 2022-11-28",
	];
	if (body) args.push("--input", "-");
	args.push("--", endpoint);
	const cwd = homedir();
	// Keep the normal CLI configuration/keychain, but do not hand the child other server credentials.
	const env = {
		PATH:
			process.platform === "darwin"
				? [process.env.PATH, "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"]
						.filter(Boolean)
						.join(delimiter)
				: process.env.PATH,
		HOME: cwd,
		USERPROFILE: process.env.USERPROFILE,
		SystemRoot: process.env.SystemRoot,
		APPDATA: process.env.APPDATA,
		XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
		GH_CONFIG_DIR: process.env.GH_CONFIG_DIR,
		GH_HOST: "github.com",
		GH_PROMPT_DISABLED: "1",
		GH_NO_UPDATE_NOTIFIER: "1",
		GH_NO_EXTENSION_UPDATE_NOTIFIER: "1",
		NO_COLOR: "1",
	};
	return new Promise((resolve, reject) => {
		const child = execFile(
			"gh",
			args,
			{ cwd, env, shell: false, signal, timeout, killSignal: "SIGKILL", maxBuffer: 4 * 1024 * 1024 },
			(error, stdout) => {
				// Never propagate CLI exceptions, which may carry argv, response bodies, and raw stderr.
				if (error?.code === "ENOENT") return reject(new GithubError(say("ghMissing")));
				if (error?.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") {
					return reject(new GithubError(say("ghTooMuch")));
				}
				if (error?.killed || error?.code === "ABORT_ERR")
					return reject(new GithubError(say(cancelled(signal) ? "ghCancelled" : "ghTimeout")));
				// `gh` without an account ends with 4 and asks GitHub nothing.
				if (error?.code === 4) return reject(new GithubError(say("ghSignIn")));
				const split = /\r?\n\r?\n/.exec(stdout);
				const headers = split ? stdout.slice(0, split.index) : "";
				const status = /^HTTP\/[\d.]+ (\d{3})\b/.exec(headers)?.[1];
				const answer = refusalOf(status, split ? stdout.slice(split.index + split[0].length) : "");
				if (error || !split || !status?.startsWith("2"))
					return reject(new GithubError(say(whyOf(answer.status, answer.said)), answer));
				try {
					const data: unknown = JSON.parse(stdout.slice(split.index + split[0].length));
					// Follow only locally constructed page URLs, never an endpoint supplied by a response header.
					const hasNext = /^link:[^\r\n]*;\s*rel="next"/im.test(headers);
					resolve({ data, hasNext });
				} catch {
					reject(new GithubError(say("ghUnreadable")));
				}
			},
		);
		// A command may fail or be cancelled before reading stdin.
		child.stdin?.on("error", () => {});
		child.stdin?.end(body ? JSON.stringify(body) : undefined);
	});
};

/** Whether whoever asked gave up, and not a time limit (`AbortSignal.timeout`'s reason). */
function cancelled(signal: AbortSignal) {
	return signal.aborted && (signal.reason as { name?: unknown } | undefined)?.name !== "TimeoutError";
}

/** Which of our own words say why GitHub refused. */
export function whyOf(status: number | undefined, said: string) {
	// Without an account `gh` asks as anyone, and GitHub answers with a limit of none and the offer to sign in.
	if (status === 401 || /authenticated requests get a higher rate limit/i.test(said)) return "ghSignIn";
	if (status === 404) return "ghNotFound";
	if (status === 429 || /rate limit/i.test(said)) return "ghRateLimit";
	if (status === 403) return "ghForbidden";
	return status !== undefined && status >= 500 ? "ghDown" : "ghFailed";
}

/** What a refused request answered: its status, and the short words of its JSON (never its headers or gh's stderr). */
function refusalOf(status: string | undefined, body: string) {
	let data: unknown;
	try {
		data = JSON.parse(body);
	} catch {
		data = undefined;
	}
	const { message, errors } = (data ?? {}) as { message?: unknown; errors?: unknown };
	const more = (Array.isArray(errors) ? errors : []).map((each) =>
		typeof each === "string" ? each : (each as { message?: unknown } | null)?.message,
	);
	const said = [message, ...more]
		.filter((each) => typeof each === "string")
		.join(" · ")
		.slice(0, 400);
	return { ...(status === undefined ? {} : { status: Number(status) }), said, data };
}

export function repoEndpoint({ owner, repo, number }: Ref) {
	if (
		!owner ||
		owner.length > 39 ||
		!matches(/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/, owner) ||
		!repo ||
		repo.length > 100 ||
		!matches(/^[A-Za-z0-9_.-]+$/, repo) ||
		repo === "." ||
		repo === ".." ||
		!Number.isSafeInteger(number) ||
		number < 1
	)
		throw new GithubError(say("refInvalid"));
	return `repos/${owner}/${repo}`;
}

// '$' accepts a position before a final newline; use full-match equality for interpolated values.
export function matches(pattern: RegExp, value: string) {
	return pattern.exec(value)?.[0] === value;
}

export function object(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== "object" || Array.isArray(value)) throw shapeError();
	return value as Record<string, unknown>;
}
export function text(value: unknown): string {
	if (typeof value !== "string") throw shapeError();
	return value;
}
export function integer(value: unknown): number {
	if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw shapeError();
	return value;
}
export function list(value: unknown): unknown[] {
	if (!Array.isArray(value)) throw shapeError();
	return value;
}
export function shapeError() {
	return new GithubError(say("ghShape"));
}
export function login(value: unknown) {
	return value === null ? "Unknown" : text(object(value).login);
}
export function shaOf(value: unknown) {
	const sha = text(value);
	if (!matches(SHA, sha)) throw shapeError();
	return sha.toLowerCase();
}
export function safeUrl(value: unknown, githubOnly = false) {
	if (typeof value !== "string" || value.length > 4096) return "";
	try {
		const url = new URL(value);
		return url.protocol === "https:" && !url.username && !url.password && (!githubOnly || url.host === "github.com")
			? url.href
			: "";
	} catch {
		return "";
	}
}

export async function prRecord(request: GithubRequest, ref: Ref, endpoint: string, signal: AbortSignal) {
	let reply: Reply;
	try {
		reply = await request({ endpoint, signal });
	} catch (error) {
		// An issue has a number of the same row: `owner/repo#12` may name one.
		if (error instanceof GithubError && error.status === 404)
			throw new GithubError(say("prNotFound", `${ref.owner}/${ref.repo}`, ref.number), {
				status: 404,
				said: error.said,
				data: error.data,
			});
		throw error;
	}
	const row = object(reply.data);
	const base = object(row.base);
	const head = object(row.head);
	const repo = text(object(base.repo).full_name);
	if (repo.toLowerCase() !== `${ref.owner}/${ref.repo}`.toLowerCase() || row.number !== ref.number)
		throw new GithubError(say("prMoved", repo, integer(row.number)));
	if (typeof row.draft !== "boolean") throw shapeError();
	return {
		title: text(row.title),
		body: row.body === null ? "" : text(row.body),
		author: login(row.user),
		state: row.merged === true ? "merged" : text(row.state),
		draft: row.draft,
		base: text(base.ref),
		head: text(head.ref),
		sha: shaOf(head.sha),
		baseSha: shaOf(base.sha),
		updatedAt: text(row.updated_at),
		changedFiles: integer(row.changed_files),
	};
}

export type PrRecord = Awaited<ReturnType<typeof prRecord>>;
export function sameDiff(a: PrRecord, b: PrRecord) {
	return a.sha === b.sha && a.baseSha === b.baseSha && a.base === b.base;
}

/** Every page of `endpoint`, up to the most read. `expected` rows, when known, are asked for all at once. */
export async function pages(
	request: GithubRequest,
	endpoint: string,
	signal: AbortSignal,
	what: What,
	warnings: MessageData[],
	{ unwrap = list, expected = 0 }: { unwrap?: (data: unknown) => unknown[]; expected?: number } = {},
) {
	const rows: unknown[] = [];
	const ask = (page: number) =>
		request({
			endpoint: `${endpoint}${endpoint.includes("?") ? "&" : "?"}per_page=${PAGE_SIZE}&page=${page}`,
			signal,
		});
	const ahead = Array.from({ length: Math.min(MAX_PAGES, Math.ceil(expected / PAGE_SIZE)) }, (_, at) => ask(at + 1));
	// Each is awaited in its turn below, or left when an earlier one failed.
	for (const each of ahead) each.catch(() => {});
	for (let page = 1; page <= MAX_PAGES; page++) {
		try {
			const reply = await (ahead[page - 1] ?? ask(page));
			const batch = unwrap(reply.data);
			if (batch.length > PAGE_SIZE) throw shapeError();
			rows.push(...batch);
			if (!reply.hasNext) return rows;
		} catch (error) {
			if (!(error instanceof GithubError) || signal.aborted) throw error;
			warnings.push(say("warnPartial", what, error.text.key));
			return rows;
		}
	}
	warnings.push(say("warnCapped", what, MAX_PAGES * PAGE_SIZE));
	return rows;
}

function normalize<T>(
	rows: unknown[],
	what: What,
	warnings: MessageData[],
	read: (row: Record<string, unknown>) => T,
): T[] {
	const result: T[] = [];
	let skipped = false;
	for (const row of rows) {
		try {
			result.push(read(object(row)));
		} catch (error) {
			if (!(error instanceof GithubError)) throw error;
			skipped = true;
		}
	}
	if (skipped) warnings.push(say("warnOmitted", what));
	return result;
}

function fileOf(row: Record<string, unknown>): Snapshot["files"][number] {
	return {
		path: text(row.filename),
		status: text(row.status),
		additions: integer(row.additions),
		deletions: integer(row.deletions),
		patch: typeof row.patch === "string" ? row.patch : null,
	};
}

function commentOf(row: Record<string, unknown>, inline: boolean, createdAt = text(row.created_at)) {
	const side: Snapshot["comments"][number]["side"] =
		inline && (row.side === "LEFT" || row.side === "RIGHT") ? row.side : null;
	const line = inline && row.line != null ? integer(row.line) : null;
	return {
		id: integer(row.id),
		author: login(row.user),
		body: withoutMark(text(row.body)),
		url: safeUrl(row.html_url, true),
		path: inline ? text(row.path) : null,
		startLine: inline && row.start_line != null ? integer(row.start_line) : line,
		line,
		side,
		resolved: null as boolean | null,
		outdated: inline && line === null,
		createdAt,
	};
}

export function opSignal(signal?: AbortSignal, ms = 22_000) {
	const timeout = AbortSignal.timeout(ms);
	return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

/** The mark a review sent from here carries, unseen on GitHub: how a send that lost its answer is found again. */
export const markOf = (submission: string) => `<!-- pi-roam-review:${submission} -->`;
const withoutMark = (body: string) => body.replace(/\s*<!-- pi-roam-review:[0-9a-f-]+ -->/g, "");

/**
 * A call with GraphQL. The only write made with it takes a PR out of draft; never a merge: `mergePullRequest` skips
 * rules an administrator may bypass.
 */
export async function graphql(
	request: GithubRequest,
	query: string,
	variables: Record<string, Json>,
	signal: AbortSignal,
): Promise<Record<string, unknown>> {
	return object(object((await request({ endpoint: "graphql", signal, body: { query, variables } })).data).data);
}

const THREADS = `query($owner: String!, $repo: String!, $number: Int!, $after: String) {
	viewer { login }
	repository(owner: $owner, name: $repo) { pullRequest(number: $number) {
		reviewThreads(first: 100, after: $after) {
			pageInfo { hasNextPage endCursor }
			nodes { isResolved isOutdated comments(first: 100) { nodes { databaseId } } }
		}
	} }
}`;

const RECENT = `query {
	viewer { login }
	mine: search(query: "is:pr is:open archived:false involves:@me sort:updated-desc", type: ISSUE, first: 20) { ...found }
	repos: search(query: "is:pr is:open archived:false user:@me sort:updated-desc", type: ISSUE, first: 20) { ...found }
}
fragment found on SearchResultItemConnection { nodes { ... on PullRequest {
	number title isDraft updatedAt author { login } repository { nameWithOwner }
} } }`;

type Threads = { viewer: string | null; byComment: Map<number, { resolved: boolean; outdated: boolean }> };

/** Which comments are in a resolved or outdated thread (only GraphQL says it), and whose account this is. */
async function threadsOf(
	request: GithubRequest,
	ref: Ref,
	signal: AbortSignal,
	warnings: MessageData[],
): Promise<Threads> {
	const threads: Threads = { viewer: null, byComment: new Map() };
	let after: string | null = null;
	try {
		for (let page = 1; page <= MAX_PAGES; page++) {
			const data = await graphql(request, THREADS, { ...ref, after }, signal);
			threads.viewer = login(data.viewer);
			const { nodes, pageInfo } = object(object(object(data.repository).pullRequest).reviewThreads);
			for (const node of list(nodes).map(object)) {
				const state = { resolved: node.isResolved === true, outdated: node.isOutdated === true };
				for (const comment of list(object(node.comments).nodes).map(object))
					threads.byComment.set(integer(comment.databaseId), state);
			}
			const { hasNextPage, endCursor } = object(pageInfo);
			if (hasNextPage !== true) return threads;
			after = text(endCursor);
		}
		warnings.push(say("warnThreadsMany"));
	} catch (error) {
		if (!(error instanceof GithubError) || signal.aborted) throw error;
		warnings.push(say("warnThreads"));
	}
	return threads;
}

export function github(request: GithubRequest = requestGithub) {
	/** The pull requests found too big for the quick way: it isn't tried on them again. */
	const big = new Set<string>();
	return {
		async load(ref: Ref, callerSignal?: AbortSignal): Promise<Snapshot> {
			const repo = repoEndpoint(ref);
			const pull = `${repo}/pulls/${ref.number}`;
			// Over with the load, however it ends: nothing asked for goes on by itself.
			const over = new AbortController();
			const signal = AbortSignal.any([opSignal(callerSignal, LOAD_MS), over.signal]);
			const warnings: MessageData[] = [];
			/** The long way: any size, and each failure in its own words. */
			const slowly = async () => {
				// What people said hangs from no commit: it is asked for at once.
				const talk = Promise.all([
					pages(request, `${repo}/issues/${ref.number}/comments`, signal, "talk", warnings),
					pages(request, `${pull}/comments`, signal, "inline", warnings),
					pages(request, `${pull}/reviews`, signal, "reviews", warnings),
					threadsOf(request, ref, signal, warnings),
				]);
				talk.catch(() => {});
				const initial = await prRecord(request, ref, pull, signal);
				const commit = `${repo}/commits/${initial.sha}`;
				// Files are read by PR number, not commit: the PR must be the same before and after them.
				const files = async () => {
					const rows = await pages(request, `${pull}/files`, signal, "files", warnings, {
						expected: initial.changedFiles,
					});
					const current = await prRecord(request, ref, pull, signal);
					if (!sameDiff(initial, current)) throw new GithubError(say("prChangedLoading"));
					return [rows, current] as const;
				};
				const [[fileRows, current], runRows, statusRows, [issueRows, inlineRows, reviewRows, threads]] =
					await Promise.all([
						files(),
						pages(request, `${commit}/check-runs?filter=latest`, signal, "runs", warnings, {
							unwrap: (data) => list(object(data).check_runs),
						}),
						pages(request, `${commit}/status`, signal, "statuses", warnings, {
							unwrap: (data) => list(object(data).statuses),
						}),
						talk,
					]);
				return { fileRows, current, runRows, statusRows, issueRows, inlineRows, reviewRows, threads };
			};
			const read = async () => {
				const quick = big.has(pull) ? "big" : await quickly(request, ref, signal);
				if (quick === "big") big.add(pull);
				if (quick === "big" || quick === undefined) return slowly();
				return {
					...{ fileRows: quick.files, current: quick.record, runRows: quick.runs, statusRows: quick.statuses },
					...{ issueRows: quick.talk, inlineRows: quick.inline, reviewRows: quick.reviews },
					threads: { viewer: quick.viewer, byComment: quick.threads } as Threads,
				};
			};
			const { fileRows, current, runRows, statusRows, issueRows, inlineRows, reviewRows, threads } =
				await read().finally(() => over.abort());

			const files = normalize(fileRows, "files", warnings, fileOf);
			if (files.length < current.changedFiles) warnings.push(say("warnFiles"));
			let patchRoom = PATCH_BUDGET;
			let patchesOmitted = false;
			for (const file of files) {
				if (file.patch !== null && file.patch.length <= patchRoom) patchRoom -= file.patch.length;
				else {
					patchesOmitted ||= file.patch !== null || file.additions + file.deletions > 0;
					file.patch = null;
				}
			}
			if (patchesOmitted) warnings.push(say("warnPatches"));
			const checks = [
				...normalize(runRows, "runs", warnings, (row) => ({
					name: text(row.name),
					status: row.conclusion == null ? text(row.status) : text(row.conclusion),
					url: safeUrl(row.details_url) || safeUrl(row.html_url),
				})),
				...normalize(statusRows, "statuses", warnings, (row) => ({
					name: text(row.context),
					status: text(row.state),
					url: safeUrl(row.target_url),
				})),
			];
			const sortedComments = [
				...normalize(issueRows, "talk", warnings, (row) => commentOf(row, false)),
				...normalize(inlineRows, "inline", warnings, (row) => commentOf(row, true)),
				...normalize(reviewRows, "reviews", warnings, (row) => {
					if (typeof row.body !== "string" || !withoutMark(row.body).trim() || row.state === "PENDING")
						return null;
					return commentOf(row, false, text(row.submitted_at));
				}).filter((row) => row !== null),
			].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id);
			let commentRoom = COMMENT_BUDGET;
			let commentsTruncated = false;
			// Keep the most recent comment text if the total display budget is exceeded.
			const comments = sortedComments
				.reverse()
				.map(({ createdAt: _, ...comment }) => {
					const thread = comment.path === null ? undefined : threads.byComment.get(comment.id);
					if (thread !== undefined) {
						comment.resolved = thread.resolved;
						comment.outdated ||= thread.outdated;
					}
					if (comment.body.length > commentRoom) {
						comment.body = comment.body.slice(0, commentRoom);
						commentsTruncated = true;
					}
					commentRoom -= comment.body.length;
					return comment;
				})
				.reverse();
			if (commentsTruncated) warnings.push(say("warnComments"));
			const body = current.body.slice(0, 32_000);
			if (body.length < current.body.length) warnings.push(say("warnBody"));
			return {
				title: current.title,
				body,
				author: current.author,
				state: current.state,
				draft: current.draft,
				base: current.base,
				head: current.head,
				sha: current.sha,
				viewer: threads.viewer,
				updatedAt: current.updatedAt,
				files,
				checks,
				comments,
				warnings,
			};
		},

		/** The open pull requests this account takes part in or owns the repository of, the newest change first. */
		async recent(callerSignal?: AbortSignal): Promise<Recent> {
			const data = await graphql(request, RECENT, {}, opSignal(callerSignal));
			const found = new Map<string, Recent["prs"][number]>();
			for (const node of [data.mine, data.repos].flatMap((each) => list(object(each).nodes))) {
				// One this account may not read comes as none.
				if (node === null || typeof node !== "object" || !("number" in node)) continue;
				const row = object(node);
				const [owner = "", repo = ""] = text(object(row.repository).nameWithOwner).split("/");
				const pr = {
					...{ owner, repo, number: integer(row.number), title: text(row.title), draft: row.isDraft === true },
					...{ author: login(row.author), updatedAt: text(row.updatedAt) },
				};
				found.set(`${owner}/${repo}#${pr.number}`, pr);
			}
			const prs = [...found.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
			return { viewer: login(data.viewer), prs: prs.slice(0, RECENT_MAX) };
		},

		async publish({ pr, comment }: PublishArgs, callerSignal?: AbortSignal): Promise<string> {
			const repo = repoEndpoint(pr);
			const pull = `${repo}/pulls/${pr.number}`;
			const signal = opSignal(callerSignal);
			const { path, line, side, body, sha } = comment;
			if (!body.trim() || body.length > 65_536 || body.includes("\0")) throw new GithubError(say("commentInvalid"));
			if (!matches(SHA, sha)) throw new GithubError(say("commentReload"));
			const general = path === null && line === null && side === null;
			const anchor =
				path !== null &&
				validPath(path) &&
				line !== null &&
				Number.isSafeInteger(line) &&
				line > 0 &&
				(side === "LEFT" || side === "RIGHT")
					? { path, line, side }
					: undefined;
			if (!general && !anchor) throw new GithubError(say("commentAnchor"));
			const initial = await prRecord(request, pr, pull, signal);
			const stale = () => new GithubError(say("commentStale"));
			if (initial.sha !== sha.toLowerCase()) throw stale();
			if (anchor) {
				const files = await pages(request, `${pull}/files`, signal, "files", []);
				const match = files.map(object).find((row) => row.filename === anchor.path);
				if (
					!match ||
					typeof match.patch !== "string" ||
					!quoteOf(match.patch, { ...anchor, startLine: anchor.line })
				) {
					throw new GithubError(say("commentLine"));
				}
				// Files are read by PR number, not SHA. Check again immediately before writing.
				if (!sameDiff(initial, await prRecord(request, pr, pull, signal))) throw stale();
			}
			if (signal.aborted) throw new GithubError(say("commentCancelled"));
			try {
				const reply = await request({
					endpoint: anchor ? `${pull}/comments` : `${repo}/issues/${pr.number}/comments`,
					signal,
					body: anchor ? { body, commit_id: initial.sha, ...anchor } : { body },
				});
				const url = safeUrl(object(reply.data).html_url, true);
				if (!url) throw shapeError();
				return url;
			} catch {
				// A timeout or invalid response can occur after GitHub accepted the write. Never retry it automatically.
				throw new GithubError(say("commentUnconfirmed"));
			}
		},
	};
}

export function validPath(path: string) {
	return (
		path.length > 0 &&
		path.length <= 4096 &&
		!path.includes("\0") &&
		path.split("/").every((part) => part !== "" && part !== "." && part !== "..")
	);
}
