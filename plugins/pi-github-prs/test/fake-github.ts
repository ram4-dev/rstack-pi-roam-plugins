// A GitHub that keeps one PR in memory and records every write: what the tests write to instead of the real one. As a
// `GithubRequest` for the server's code, and behind a fake `gh` (`fakeGh`) for a whole Pi.

import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { chmod, mkdtemp, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { GithubError, type GithubRequest, object } from "../github.ts";
import { say } from "../messages.ts";

export const REF = { owner: "octocat", repo: "example", number: 127 };
export const SHA = "a".repeat(40);
export const NEXT = "b".repeat(40);
export const BASE = "c".repeat(40);
export const PATCH = [
	"@@ -1,6 +1,7 @@",
	" import { open } from './door.ts';",
	"-const wait = 10;",
	"-const tries = 1;",
	"+const wait = 100;",
	"+const tries = 3;",
	"+const quiet = true;",
	" ",
	" export function knock() {",
	"   return open(wait, tries);",
	"@@ -20,2 +21,3 @@ export function leave() {",
	"   close();",
	"+  log('left');",
	" }",
].join("\n");
const URL_OF = `https://github.com/${REF.owner}/${REF.repo}/pull/${REF.number}`;

type Row = Record<string, unknown>;
type Write = { method: string; endpoint: string; body: Row };

export function fakeGithub() {
	const at = {
		viewer: "rama",
		author: "alice",
		title: "Knock three times",
		sha: SHA,
		state: "OPEN",
		draft: false,
		mergeable: "MERGEABLE",
		merge: "CLEAN",
		decision: null as string | null,
		queue: false,
		inQueue: false,
		permission: "ADMIN",
		approvedBy: [] as string[],
		changesBy: [] as string[],
		checks: [{ name: "test", conclusion: "SUCCESS" as string | null, required: false }],
		rules: [] as Row[],
		protection: null as Row | null,
		bypass: "always",
		behind: 0,
		files: [
			{ filename: "src/knock.ts", status: "modified", additions: 4, deletions: 2, patch: PATCH },
			{
				filename: "README.md",
				status: "modified",
				additions: 1,
				deletions: 0,
				patch: "@@ -1 +1,2 @@\n # Door\n+Knock.",
			},
		] as Row[],
		threads: [{ id: 501, path: "src/knock.ts", line: 3, body: "Why three?", resolved: false }] as {
			id: number;
			path: string;
			line: number | null;
			body: string;
			resolved: boolean;
		}[],
		reviews: [] as { id: number; body: string; event: string; mine: boolean }[],
		writes: [] as Write[],
		/** Run before a write takes effect, or after it: throwing after it loses the answer. */
		before: undefined as ((write: Write) => void) | undefined,
		after: undefined as ((write: Write) => void) | undefined,
		/** The open ones of this account, and those it was asked to review, as a search gives them; and how often it was. */
		open: [] as Row[],
		asked: [] as Row[],
		watched: 0,
		/** How many times the PR was read. */
		loads: 0,
		/** Every read fails with this, or never answers. */
		fail: undefined as GithubError | undefined,
		hang: false,
		mergeResult: "merged" as "merged" | "failed" | "pending",
	};

	/** The whole PR but its diffs, as the quick way asks for it. */
	function whole(): Row {
		const all = (nodes: Row[]) => ({ pageInfo: { hasNextPage: false }, nodes });
		const createdAt = "2026-12-01T00:00:00Z";
		const pullRequest = {
			...{ number: REF.number, title: at.title, body: "It was too quiet.", state: at.state, isDraft: at.draft },
			...{ updatedAt: createdAt, changedFiles: at.files.length, author: { __typename: "User", login: at.author } },
			...{ baseRefName: "main", baseRefOid: BASE, headRefName: "knock", headRefOid: at.sha },
			comments: all([]),
			reviews: all(
				at.reviews.map(({ id, body }) => ({
					...{ databaseId: id, body, state: "COMMENTED", submittedAt: createdAt },
					...{ url: `${URL_OF}#pullrequestreview-${id}`, author: { __typename: "User", login: at.viewer } },
				})),
			),
			reviewThreads: all(
				at.threads.map(({ id, path, line, body, resolved }) => ({
					...{ isResolved: resolved, isOutdated: line === null, diffSide: "RIGHT" },
					comments: all([
						{
							...{ databaseId: id, body, path, line, startLine: null, outdated: line === null, createdAt },
							...{ url: `${URL_OF}#discussion_r${id}`, author: { __typename: "User", login: "bob" } },
						},
					]),
				})),
			),
			commits: {
				nodes: [
					{
						commit: {
							oid: at.sha,
							statusCheckRollup: {
								contexts: all(
									at.checks.map(({ name, conclusion }) => ({
										...{ __typename: "CheckRun", name, conclusion, detailsUrl: "", url: "" },
										status: conclusion === null ? "IN_PROGRESS" : "COMPLETED",
									})),
								),
							},
						},
					},
				],
			},
		};
		return {
			viewer: { login: at.viewer },
			repository: { nameWithOwner: `${REF.owner}/${REF.repo}`, pullRequest },
		};
	}

	function graphql(query: string): Row {
		if (query.includes("fragment who")) return whole();
		if (query.includes("asked: search(")) {
			at.watched++;
			return { viewer: { login: at.viewer }, mine: { nodes: at.open }, asked: { nodes: at.asked } };
		}
		if (query.includes("search(")) {
			const node = (repo: string, number: number, title: string) => ({
				...{
					number,
					title,
					isDraft: number === 9,
					updatedAt: "2026-12-01T00:00:00Z",
					author: { login: at.author },
				},
				repository: { nameWithOwner: `${REF.owner}/${repo}` },
			});
			const mine = { nodes: [node(REF.repo, REF.number, at.title), node("other", 9, "Not here any more")] };
			return { viewer: { login: at.viewer }, mine, repos: mine };
		}
		const reviews = at.reviews.map((each) => ({
			url: `${URL_OF}#pullrequestreview-${each.id}`,
			body: each.body,
			viewerDidAuthor: each.mine,
		}));
		const opinions = [
			...at.approvedBy.map((name) => ({ state: "APPROVED", author: { login: name } })),
			...at.changesBy.map((name) => ({ state: "CHANGES_REQUESTED", author: { login: name } })),
		];
		return {
			viewer: { login: at.viewer },
			repository: {
				isArchived: false,
				viewerPermission: at.permission,
				mergeCommitAllowed: true,
				squashMergeAllowed: true,
				rebaseMergeAllowed: false,
				deleteBranchOnMerge: false,
				pullRequest: {
					id: "PR_127",
					title: at.title,
					state: at.state,
					isDraft: at.draft,
					baseRefName: "main",
					headRefName: "knock",
					headRefOid: at.sha,
					mergeable: at.mergeable,
					mergeStateStatus: at.merge,
					reviewDecision: at.decision,
					isMergeQueueEnabled: at.queue,
					isInMergeQueue: at.inQueue,
					viewerCanMergeAsAdmin: true,
					mergeQueue: at.queue ? { configuration: { mergeMethod: "SQUASH" } } : null,
					autoMergeRequest: null,
					baseRef: { target: { oid: BASE }, branchProtectionRule: at.protection },
					latestOpinionatedReviews: { nodes: opinions },
					reviews: { nodes: query.includes("reviews(last") ? reviews : [] },
					reviewThreads: {
						pageInfo: { hasNextPage: false, endCursor: null },
						nodes: at.threads.map(({ id, resolved, line }) => ({
							isResolved: resolved,
							isOutdated: line === null,
							comments: { nodes: [{ databaseId: id }] },
						})),
					},
					commits: {
						nodes: [
							{
								commit: {
									oid: at.sha,
									statusCheckRollup: {
										contexts: {
											pageInfo: { hasNextPage: false },
											nodes: at.checks.map(({ name, conclusion, required }) => ({
												__typename: "CheckRun",
												name,
												status: conclusion === null ? "IN_PROGRESS" : "COMPLETED",
												conclusion,
												isRequired: required,
												checkSuite: { app: { databaseId: 15368 } },
											})),
										},
									},
								},
							},
						],
					},
				},
			},
		};
	}

	function read(path: string): unknown {
		const pull = `repos/${REF.owner}/${REF.repo}/pulls/${REF.number}`;
		if (path === pull)
			return {
				number: REF.number,
				title: at.title,
				body: "It was too quiet.",
				user: { login: at.author },
				state: at.state === "OPEN" ? "open" : "closed",
				merged: at.state === "MERGED",
				draft: at.draft,
				base: { ref: "main", sha: BASE, repo: { full_name: `${REF.owner}/${REF.repo}` } },
				head: { ref: "knock", sha: at.sha },
				updated_at: "2026-12-01T00:00:00Z",
				changed_files: at.files.length,
			};
		if (path === "user") return { login: at.viewer };
		if (path === `${pull}/files`)
			return at.files.map((file) => ({
				contents_url: `https://api.github.com/repos/${REF.owner}/${REF.repo}/contents/x?ref=${at.sha}`,
				...file,
			}));
		if (path === `${pull}/comments`)
			return at.threads.map(({ id, path, line, body }) => ({
				id,
				path,
				line,
				side: "RIGHT",
				body,
				user: { login: "bob" },
				html_url: `${URL_OF}#discussion_r${id}`,
				created_at: "2026-12-01T00:00:00Z",
			}));
		if (path === `${pull}/reviews`)
			return at.reviews.map(({ id, body }) => ({
				id,
				body,
				state: "COMMENTED",
				user: { login: at.viewer },
				html_url: `${URL_OF}#pullrequestreview-${id}`,
				submitted_at: "2026-12-01T00:00:00Z",
			}));
		if (path.endsWith("/check-runs"))
			return {
				check_runs: at.checks.map(({ name, conclusion }) => ({ name, status: "x", conclusion, details_url: "" })),
			};
		if (path.endsWith("/status")) return { statuses: [] };
		if (path.includes("/rules/branches/")) return at.rules;
		if (path.includes("/rulesets/")) return { current_user_can_bypass: at.bypass };
		if (path.includes("/compare/")) return { behind_by: at.behind };
		if (path.includes("/merge-async/"))
			return { status: at.mergeResult, details: { message: "A rule failed.", sha: NEXT } };
		if (path.includes("/issues/")) return [];
		throw refusal(404, "Not Found");
	}

	function write(call: Write): unknown {
		at.writes.push(call);
		at.before?.(call);
		let answer: unknown;
		if (call.endpoint.endsWith("/reviews")) {
			const id = 900 + at.reviews.length;
			at.reviews.push({ id, body: String(call.body.body), event: String(call.body.event), mine: true });
			for (const [index, comment] of (call.body.comments as Row[]).entries())
				at.threads.push({
					id: id * 100 + index,
					path: String(comment.path),
					line: comment.side === "RIGHT" ? Number(comment.line) : null,
					body: String(comment.body),
					resolved: false,
				});
			answer = { id, html_url: `${URL_OF}#pullrequestreview-${id}` };
		} else if (call.endpoint.endsWith("/merge-async")) {
			if (call.body.merge_action === "merge_queue") {
				at.inQueue = true;
				answer = { status: "enqueued", details: { message: "Added" } };
			} else {
				if (at.mergeResult === "merged") at.state = "MERGED";
				const details = { uuid: "u-1", expected_head_sha: call.body.sha, bypass_rules: call.body.bypass_rules };
				answer = { status: "pending", details };
			}
		} else if (call.endpoint.endsWith("/comments")) answer = { html_url: `${URL_OF}#issuecomment-1` };
		else throw refusal(404, "Not Found");
		at.after?.(call);
		return answer;
	}

	const request: GithubRequest = async ({ endpoint, method, body }) => {
		if (at.fail !== undefined) throw at.fail;
		if (at.hang) await new Promise(() => {});
		if (/\/files\?per_page=\d+&page=1$/.test(endpoint)) at.loads++;
		if (endpoint === "graphql" && String(body?.query).startsWith("mutation")) {
			assert.match(String(body?.query), /markPullRequestReadyForReview/);
			const call = { method: "POST", endpoint, body: object(body?.variables) };
			at.writes.push(call);
			at.before?.(call);
			at.draft = false;
			if (at.merge === "DRAFT") at.merge = "CLEAN";
			at.after?.(call);
			const data = { markPullRequestReadyForReview: { pullRequest: { isDraft: at.draft } } };
			return { data: { data }, hasNext: false };
		}
		if (endpoint === "graphql") return { data: { data: graphql(String(body?.query)) }, hasNext: false };
		if (body !== undefined) return { data: write({ method: method ?? "POST", endpoint, body }), hasNext: false };
		return { data: structuredClone(read(endpoint.split("?")[0]!)), hasNext: false };
	};
	return { at, request };
}

/** GitHub saying no. */
export const refusal = (status: number, said: string, data?: unknown) =>
	new GithubError(say("ghFailed"), { status, said, data });

/**
 * Puts a `gh` answering from `github` first in this process's PATH, which a Pi started here runs; answers its close.
 * The PATH stays so until the process ends: a case that timed out and goes on must never reach the real `gh`.
 */
export async function fakeGh(github: ReturnType<typeof fakeGithub>): Promise<() => Promise<void>> {
	const server = createServer(async (incoming, outgoing) => {
		let raw = "";
		for await (const part of incoming) raw += part;
		try {
			const { data } = await github.request({ ...JSON.parse(raw), signal: AbortSignal.timeout(5_000) });
			outgoing.end(JSON.stringify({ status: 200, data }));
		} catch (error) {
			const { status = 500, said = String(error) } = error as GithubError;
			outgoing.end(JSON.stringify({ status, data: { message: said } }));
		}
	});
	await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
	folder ??= await install();
	await writeFile(join(folder, "port"), String((server.address() as AddressInfo).port));
	return async () => {
		server.close();
	};
}

let folder: string | undefined;

async function install(): Promise<string> {
	const made = await mkdtemp(join(tmpdir(), "fake-gh-"));
	const script = `import { readFileSync } from "node:fs";
const args = process.argv.slice(2);
let input = "";
for await (const part of process.stdin) input += part;
const method = args[args.indexOf("--method") + 1];
const call = { endpoint: args.at(-1), ...(method === "PUT" ? { method } : {}), ...(input ? { body: JSON.parse(input) } : {}) };
const port = readFileSync(new URL("./port", import.meta.url), "utf8");
const answer = await (await fetch("http://127.0.0.1:" + port, { method: "POST", body: JSON.stringify(call) })).json();
process.stdout.write("HTTP/2.0 " + answer.status + " X\\r\\nContent-Type: application/json\\r\\n\\r\\n" + JSON.stringify(answer.data));
process.exitCode = answer.status < 300 ? 0 : 1;
`;
	await writeFile(join(made, "gh.mjs"), script);
	// Node's own path may have spaces, which a script's first line can't name.
	await writeFile(join(made, "gh"), `#!/bin/sh\nexec "${process.execPath}" "${join(made, "gh.mjs")}" "$@"\n`);
	await chmod(join(made, "gh"), 0o755);
	process.env.PATH = `${made}${delimiter}${process.env.PATH}`;
	// Were the real `gh` ever run by mistake, it would find no account here.
	process.env.GH_CONFIG_DIR = made;
	process.on("exit", () => rmSync(made, { recursive: true, force: true }));
	return made;
}
