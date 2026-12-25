// GitHub through the `gh` of the machine Pi's server runs on, signed in as its owner. The credential stays with `gh`:
// nothing here reads it, asks for it or could pass it on; only GitHub's answers come back. Server only.

import { homedir } from "node:os";
import { epochNow } from "@earendil-works/pi-roam/v1";
import { ProgramFailed, runProgram } from "@earendil-works/pi-roam/v1/server/shell-env";
import { issuesIn } from "./board.ts";
import type { Merged } from "./board-contract.ts";
import {
	type GithubDetail,
	type GithubIssue,
	type GithubProblem,
	type RepoCopy,
	refOf,
	type Visibility,
} from "./github-contract.ts";
import { type IssueFacts, type PullFacts, pullOf, stepsOf, stuckOf } from "./history.ts";
import type { Trail } from "./map-contract.ts";

/** How many open and closed issues, and comments, are read. */
const OPEN = 100;
const CLOSED = 10;
const COMMENTS = 30;
/** The longest comment kept of GitHub; the rest is there. */
const COMMENT = 5_000;

/** What finds an issue again whose answer was lost: a comment GitHub does not show. */
export const markLine = (mark: string) => `<!-- pi-captains:${mark} -->`;
const MARK_LINE = /\s*<!-- pi-captains:[0-9a-f-]+ -->\s*$/;

/** A request GitHub did not do. `unsure`: it may have been done all the same (the answer was lost). */
export class GithubFailed extends Error {
	readonly problem: GithubProblem;
	readonly unsure: boolean;

	constructor(kind: GithubProblem["kind"], detail: string, unsure: boolean) {
		super(detail);
		this.problem = { kind, detail, at: epochNow() };
		this.unsure = unsure;
	}
}

const TEXTS = {
	start: "GitHub's program `gh` is not installed on the machine Pi runs on",
	long: "GitHub took too long to answer",
	much: "GitHub answered with more than fits",
	stopped: "The request to GitHub was stopped",
};

// biome-ignore lint/suspicious/noExplicitAny: GitHub's answers; each reader below checks what it takes.
type Json = any;

/** `gh api` with `args`, its answer read as JSON (`null` for none). */
async function api(args: readonly string[]): Promise<Json> {
	const { PATH = "", ...env } = process.env;
	let ran: Awaited<ReturnType<typeof runProgram>>;
	try {
		ran = await runProgram("gh", ["api", "--hostname", "github.com", ...args], {
			// A server started by the desktop app has no Homebrew in its path.
			env: {
				...env,
				PATH: [PATH, "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"].filter(Boolean).join(":"),
				GH_PROMPT_DISABLED: "1",
				GH_NO_UPDATE_NOTIFIER: "1",
				GH_DEBUG: "",
				NO_COLOR: "1",
			},
			cwd: homedir(),
			timeoutMs: 30_000,
			maxBytes: 16 * 1024 * 1024,
			texts: TEXTS,
		});
	} catch (error) {
		if (!(error instanceof ProgramFailed)) throw error;
		if (error.reason === "start") throw new GithubFailed("missing", TEXTS.start, false);
		throw new GithubFailed(error.reason === "much" ? "refused" : "timeout", error.message, true);
	}
	const out = json(ran.stdout.toString("utf8"));
	if (ran.code === 0) return out;
	throw failure(ran.code, out, ran.stderr.toString("utf8"));
}

function json(text: string): Json {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

/** Why `gh` ended with `code`. What it printed is only matched, never passed on: GitHub's own message alone is. */
function failure(code: number | null, out: Json, printed: string): GithubFailed {
	const status = Number(/\(HTTP (\d{3})\)/.exec(printed)?.[1] ?? 0);
	const graph = Array.isArray(out?.errors) ? out.errors[0] : undefined;
	const message = [out?.message, graph?.message].find((each) => typeof each === "string" && each !== "") as
		| string
		| undefined;
	const said = message === undefined ? "" : `: ${message.slice(0, 300)}`;
	const failed = (kind: GithubProblem["kind"], text: string, unsure = false) =>
		new GithubFailed(kind, `${text}${said}`, unsure);
	if (code === 4 || status === 401)
		return failed("auth", "`gh` is not signed in to GitHub on the machine Pi runs on (`gh auth login` there)");
	if (status === 429 || graph?.type === "RATE_LIMITED" || /rate limit/i.test(message ?? ""))
		return failed("limit", "GitHub's request limit is used up for now");
	if (status === 404 || status === 410 || graph?.type === "NOT_FOUND")
		return failed("notFound", "GitHub has no such repository or issue, or this account can't see it");
	if (status === 403 || graph?.type === "FORBIDDEN" || graph?.type === "INSUFFICIENT_SCOPES")
		return failed("permission", "This GitHub account may not do that");
	if (status >= 500) return failed("offline", `GitHub is failing (HTTP ${status})`, true);
	if (status >= 400 || graph !== undefined) return failed("refused", "GitHub refused the request");
	return failed("offline", "GitHub could not be reached", true);
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const count = (value: unknown): number => (Number.isSafeInteger(value) ? (value as number) : 0);
const list = (value: Json): Json[] => (Array.isArray(value) ? value.filter((each) => each !== null) : []);
const cut = (value: unknown): string => {
	const whole = text(value);
	return whole.length <= COMMENT ? whole : `${whole.slice(0, COMMENT)}\n\n[…]`;
};
/** An address of github.com, and nothing else that could be put in a link. */
const address = (value: unknown): string => (text(value).startsWith("https://github.com/") ? text(value) : "");
const visibilityOf = (value: unknown): Visibility => {
	const name = text(value).toLowerCase();
	return name === "public" || name === "private" || name === "internal" ? name : "unknown";
};
/** A deleted account has no author. */
const author = (value: Json): string => text(value?.login) || "ghost";

const ISSUE = "number title state url updatedAt author{login} labels(first:30){nodes{name}}";

/** An issue as GraphQL or REST has it. */
function issueOf(node: Json): GithubIssue {
	return {
		number: count(node.number),
		title: text(node.title),
		open: text(node.state).toUpperCase() === "OPEN",
		labels: list(node.labels?.nodes ?? node.labels).map((label) => text(label.name)),
		author: author(node.author ?? node.user),
		url: address(node.html_url ?? node.url),
		updatedAt: text(node.updatedAt ?? node.updated_at),
	};
}

async function graph(query: string, repo: string, number?: number, after?: string): Promise<Json> {
	const [owner = "", name = ""] = repo.split("/");
	const args = ["graphql", "-f", `query=${query}`, "-f", `owner=${owner}`, "-f", `name=${name}`];
	if (after !== undefined) args.push("-f", `after=${after}`);
	const answer = await api(number === undefined ? args : [...args, "-F", `number=${number}`]);
	const repository = answer?.data?.repository;
	if (typeof repository !== "object" || repository === null)
		throw new GithubFailed("refused", "GitHub gave an answer that can't be read", false);
	return repository;
}

/** A repository's visibility now, and its name as GitHub writes it. */
export async function readRepo(repo: string): Promise<{ readonly repo: string; readonly visibility: Visibility }> {
	const found = await graph(
		"query($owner:String!,$name:String!){repository(owner:$owner,name:$name){nameWithOwner visibility}}",
		repo,
	);
	return { repo: text(found.nameWithOwner) || repo, visibility: visibilityOf(found.visibility) };
}

export async function readIssues(repo: string): Promise<RepoCopy> {
	const order = "orderBy:{field:UPDATED_AT,direction:DESC}";
	const found = await graph(
		`query($owner:String!,$name:String!){repository(owner:$owner,name:$name){visibility
			open:issues(first:${OPEN},states:[OPEN],${order}){totalCount nodes{${ISSUE}}}
			closed:issues(first:${CLOSED},states:[CLOSED],${order}){nodes{${ISSUE}}}}}`,
		repo,
	);
	return {
		repo,
		visibility: visibilityOf(found.visibility),
		issues: [...list(found.open?.nodes), ...list(found.closed?.nodes)].map(issueOf),
		open: count(found.open?.totalCount),
		at: epochNow(),
		problem: null,
	};
}

export async function readIssue(repo: string, number: number): Promise<GithubDetail> {
	const { visibility, issue } = await graph(
		`query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){visibility
			issue(number:$number){${ISSUE} body createdAt
				comments(last:${COMMENTS}){totalCount nodes{author{login} body createdAt}}
				blockedBy(first:20){nodes{number title state url repository{nameWithOwner}}}
				closedByPullRequestsReferences(first:20,includeClosedPrs:true){
					nodes{number title state isDraft url repository{nameWithOwner}}}}}}`,
		repo,
		number,
	);
	if (typeof issue !== "object" || issue === null)
		throw new GithubFailed("notFound", "GitHub has no such issue, or this account can't see it", false);
	const ref = (node: Json) => `${text(node.repository?.nameWithOwner) || repo}#${count(node.number)}`;
	return {
		...detailOf(repo, visibilityOf(visibility), issue),
		comments: list(issue.comments?.nodes).map((comment) => ({
			author: author(comment.author),
			body: cut(comment.body),
			at: text(comment.createdAt),
		})),
		commentCount: count(issue.comments?.totalCount),
		blockedBy: list(issue.blockedBy?.nodes).map((node) => ({
			ref: ref(node),
			title: text(node.title),
			open: node.state === "OPEN",
			url: address(node.url),
		})),
		pulls: list(issue.closedByPullRequestsReferences?.nodes).map((node) => ({
			ref: ref(node),
			title: text(node.title),
			state:
				node.state === "MERGED"
					? ("merged" as const)
					: node.state === "CLOSED"
						? ("closed" as const)
						: node.isDraft === true
							? ("draft" as const)
							: ("open" as const),
			url: address(node.url),
		})),
	};
}

/** How many issues the map shows, and how many pull requests one question asks more of. */
const MAP_OPEN = 60;
const MAP_CLOSED = 30;
const PULLS_AT_ONCE = 15;

const PULL = `number state isDraft url createdAt mergedAt headRefOid repository{nameWithOwner}
	timelineItems(last:30,itemTypes:[READY_FOR_REVIEW_EVENT,CONVERT_TO_DRAFT_EVENT]){nodes{__typename
		... on ReadyForReviewEvent{createdAt} ... on ConvertToDraftEvent{createdAt}}}
	comments(last:10){nodes{createdAt authorAssociation body}}`;
const WAY = `number title state url createdAt closedAt labels(first:20){nodes{name}}
	blockedBy(first:10){nodes{number state repository{nameWithOwner}}}
	timelineItems(last:40,itemTypes:[LABELED_EVENT]){nodes{... on LabeledEvent{createdAt label{name}}}}
	closedByPullRequestsReferences(first:3,includeClosedPrs:true){nodes{${PULL}}}`;

const time = (value: unknown): number => Date.parse(text(value)) || 0;
const timeOr = (value: unknown): number | undefined => time(value) || undefined;
/** Who may write in a repository: in a public one anyone comments. */
const WRITERS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

type PullMore = Pick<PullFacts, "failing" | "signed">;

function pullFacts(node: Json, more: PullMore | undefined): PullFacts {
	return {
		number: count(node.number),
		url: address(node.url),
		state: node.state === "MERGED" ? "MERGED" : node.state === "CLOSED" ? "CLOSED" : "OPEN",
		draft: node.isDraft === true,
		createdAt: time(node.createdAt),
		mergedAt: timeOr(node.mergedAt),
		head: text(node.headRefOid),
		turns: list(node.timelineItems?.nodes).map((each) => ({
			at: time(each.createdAt),
			to: each.__typename === "ReadyForReviewEvent" ? ("ready" as const) : ("draft" as const),
		})),
		comments: list(node.comments?.nodes)
			.filter((each) => WRITERS.has(text(each.authorAssociation)))
			.map((each) => ({ at: time(each.createdAt), body: text(each.body) })),
		...more,
	};
}

/** rstack's receipt of a signed design. */
const RECEIPT = ".rstack/ael/accept.json";
const FAILED = new Set(["FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED"]);
/** Whether a merged pull request brought a signed design, by its ref: that changes no more. */
const merged = new Map<string, boolean>();

/**
 * What a pull request's files and checks say, by number: the checks of open ones alone. Apart from the issues, or
 * GitHub refuses it all as too much; what can't be read is left out, and the map still says where everything is.
 */
async function readPulls(
	repo: string,
	pulls: readonly { readonly number: number; readonly open: boolean }[],
): Promise<ReadonlyMap<number, PullMore>> {
	const more = new Map<number, PullMore>();
	const ask: string[][] = [];
	for (const { number, open } of pulls) {
		const known = open ? undefined : merged.get(refOf(repo, number));
		if (known !== undefined) {
			more.set(number, { signed: known });
			continue;
		}
		if (ask.length === 0 || ask.at(-1)!.length === PULLS_AT_ONCE) ask.push([]);
		const checks = `commits(last:1){nodes{commit{statusCheckRollup{contexts(last:40){nodes{__typename
			... on CheckRun{name conclusion annotations(first:2){nodes{message}}} ... on StatusContext{context state}}}}}}}`;
		ask.at(-1)!.push(
			`p${number}:pullRequest(number:${number}){state files(first:100){nodes{path}} ${open ? checks : ""}}`,
		);
	}
	await Promise.all(
		ask.map(async (part) => {
			const query = `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){${part.join(" ")}}}`;
			const found = await graph(query, repo).catch(() => ({}));
			for (const [key, pull] of Object.entries<Json>(found)) {
				if (typeof pull !== "object" || pull === null) continue;
				const number = Number(key.slice(1));
				const signed = list(pull.files?.nodes).some(({ path }) => path === RECEIPT);
				if (pull.state === "MERGED") merged.set(refOf(repo, number), signed);
				const checks = list(pull.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts?.nodes);
				const failing = checks
					.filter((check) => FAILED.has(text(check.conclusion ?? check.state)))
					.map((check) => ({
						name: text(check.name ?? check.context),
						said: list(check.annotations?.nodes).map((note) => text(note.message)),
					}));
				more.set(number, { signed, failing });
			}
		}),
	);
	return more;
}

/** The way every issue of `repo` came: all open ones up to a limit, and the newest closed. */
export async function readTrails(repo: string): Promise<{ readonly trails: Trail[]; readonly more: boolean }> {
	const order = "orderBy:{field:UPDATED_AT,direction:DESC}";
	const found = await graph(
		`query($owner:String!,$name:String!){repository(owner:$owner,name:$name){
			open:issues(first:${MAP_OPEN},states:[OPEN],${order}){totalCount nodes{${WAY}}}
			closed:issues(first:${MAP_CLOSED},states:[CLOSED],${order}){nodes{${WAY}}}}}`,
		repo,
	);
	const nodes = [...list(found.open?.nodes), ...list(found.closed?.nodes)];
	const here = (node: Json) => (text(node.repository?.nameWithOwner) || repo).toLowerCase() === repo.toLowerCase();
	const pullsOf = (node: Json) => list(node.closedByPullRequestsReferences?.nodes);
	const asked = new Map(
		nodes
			.flatMap((node) => pullsOf(node).filter((pull) => pull.state !== "CLOSED" && here(pull)))
			.map((pull) => [count(pull.number), { number: count(pull.number), open: pull.state === "OPEN" }]),
	);
	const more = await readPulls(repo, [...asked.values()]);
	const trails = nodes.map((node): Trail => {
		const facts: IssueFacts = {
			createdAt: time(node.createdAt),
			closedAt: timeOr(node.closedAt),
			open: node.state === "OPEN",
			labels: list(node.labels?.nodes).map((label) => text(label.name)),
			labelled: list(node.timelineItems?.nodes).map((each) => ({
				at: time(each.createdAt),
				label: text(each.label?.name),
			})),
			blockedBy: list(node.blockedBy?.nodes)
				.filter((each) => each.state === "OPEN")
				.map((each) => refOf(text(each.repository?.nameWithOwner) || repo, count(each.number))),
			pulls: pullsOf(node).map((pull) => pullFacts(pull, here(pull) ? more.get(count(pull.number)) : undefined)),
		};
		const steps = stepsOf(facts);
		const pull = pullOf(facts.pulls);
		return {
			ref: refOf(repo, count(node.number)),
			title: text(node.title),
			url: address(node.url),
			pull: pull === undefined ? null : { number: pull.number, url: pull.url },
			steps,
			stuck: stuckOf(facts, steps),
		};
	});
	return { trails, more: count(found.open?.totalCount) > list(found.open?.nodes).length };
}

/** Merged pull requests read at once, and how often at most: past them, the oldest of a long absence are left out. */
const MERGED = 25;
const MERGED_PAGES = 10;

/** What was merged into `repo` since `since`, oldest first. The texts are read here for the issues they name, no more. */
export async function readMerged(repo: string, since: number): Promise<Merged[]> {
	const all: Merged[] = [];
	let after: string | undefined;
	for (let page = 0; page < MERGED_PAGES; page++) {
		const found = await graph(
			`query($owner:String!,$name:String!,$after:String){repository(owner:$owner,name:$name){defaultBranchRef{name}
				pullRequests(first:${MERGED},after:$after,states:[MERGED],orderBy:{field:UPDATED_AT,direction:DESC}){
					pageInfo{hasNextPage endCursor}
					nodes{number title body mergedAt updatedAt baseRefName
						closingIssuesReferences(first:20){nodes{number repository{nameWithOwner}}}}}}}`,
			repo,
			undefined,
			after,
		);
		const nodes = list(found.pullRequests?.nodes);
		for (const node of nodes) {
			const at = time(node.mergedAt);
			if (at < since) continue;
			const main = text(node.baseRefName) === text(found.defaultBranchRef?.name);
			const said = issuesIn(`${text(node.title)}\n${text(node.body)}`, repo);
			const linked = list(node.closingIssuesReferences?.nodes).map((issue) =>
				refOf(text(issue.repository?.nameWithOwner) || repo, count(issue.number)),
			);
			// GitHub reads the words of what goes into the main branch, and knows a quote from a promise.
			const closes = main || linked.length > 0 ? linked : said.closes;
			const number = count(node.number);
			all.push({ repo, number, at, main, closes, names: said.names.filter((ref) => !closes.includes(ref)) });
		}
		// Merging changes one: past the first changed before, none was merged since.
		const last = nodes.at(-1);
		if (last === undefined || time(last.updatedAt) < since || found.pullRequests?.pageInfo?.hasNextPage !== true)
			break;
		after = text(found.pullRequests.pageInfo.endCursor);
	}
	return all.sort((a, b) => a.at - b.at);
}

/** Which of `pulls` are open. */
export async function openPulls(pulls: readonly string[]): Promise<string[]> {
	const byRepo = Map.groupBy(pulls, (ref) => ref.slice(0, ref.indexOf("#")));
	const open = await Promise.all(
		[...byRepo].map(async ([repo, refs]) => {
			const asked = refs.map((ref) => ref.slice(ref.indexOf("#") + 1));
			const parts = asked.map((number) => `p${number}:pullRequest(number:${number}){state}`).join(" ");
			const found = await graph(
				`query($owner:String!,$name:String!){repository(owner:$owner,name:$name){${parts}}}`,
				repo,
			);
			return refs.filter((_ref, at) => found[`p${asked[at]}`]?.state === "OPEN");
		}),
	);
	return open.flat();
}

/** What a write's own answer says of an issue, for when it can't be read again right after. */
function detailOf(repo: string, visibility: Visibility, node: Json): GithubDetail {
	return {
		repo,
		issue: issueOf(node),
		visibility,
		body: text(node.body).replace(MARK_LINE, ""),
		createdAt: text(node.createdAt ?? node.created_at),
		comments: [],
		commentCount: count(node.comments),
		blockedBy: [],
		pulls: [],
		at: epochNow(),
	};
}

export async function createIssue(
	repo: string,
	visibility: Visibility,
	{ title, body }: { readonly title: string; readonly body: string },
): Promise<GithubDetail> {
	const made = await api(["--method", "POST", `repos/${repo}/issues`, "-f", `title=${title}`, "-f", `body=${body}`]);
	if (count(made?.number) === 0) throw new GithubFailed("refused", "GitHub gave an answer that can't be read", true);
	return detailOf(repo, visibility, made);
}

/** The issue of `repo` with `mark` in its description, made after `since`. Its list, not its search, which lags. */
export async function findMarked(repo: string, visibility: Visibility, mark: string, since: number) {
	const from = new Date(since - 60_000).toISOString();
	const query = `repos/${repo}/issues?state=all&sort=created&direction=desc&per_page=100&since=${from}`;
	const found = list(await api([query])).find((node) => text(node.body).includes(markLine(mark)));
	return found === undefined ? undefined : detailOf(repo, visibility, found);
}

export async function changeIssue(
	repo: string,
	number: number,
	change: { readonly title?: string; readonly body?: string; readonly state?: "open" | "closed" },
): Promise<void> {
	const fields = Object.entries(change).flatMap(([key, value]) => ["-f", `${key}=${value}`]);
	if (change.state === "closed") fields.push("-f", "state_reason=completed");
	if (fields.length > 0) await api(["--method", "PATCH", `repos/${repo}/issues/${number}`, ...fields]);
}

/** Whether `repo` has `label`: GitHub makes a label it lacks when one is put on an issue, so this is asked before. */
export async function hasLabel(repo: string, label: string): Promise<boolean> {
	try {
		await api([`repos/${repo}/labels/${encodeURIComponent(label)}`]);
		return true;
	} catch (error) {
		if (error instanceof GithubFailed && error.problem.kind === "notFound") return false;
		throw error;
	}
}

export async function addLabel(repo: string, number: number, label: string): Promise<void> {
	await api(["--method", "POST", `repos/${repo}/issues/${number}/labels`, "-f", `labels[]=${label}`]);
}

export async function removeLabel(repo: string, number: number, label: string): Promise<void> {
	try {
		await api(["--method", "DELETE", `repos/${repo}/issues/${number}/labels/${encodeURIComponent(label)}`]);
	} catch (error) {
		// Someone took it off meanwhile.
		if (!(error instanceof GithubFailed && error.problem.kind === "notFound")) throw error;
	}
}
