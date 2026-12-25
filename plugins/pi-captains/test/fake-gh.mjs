// A `gh` that never leaves this machine: `gh api` over repositories in `state.json` of `$FAKE_GH`, as GitHub behaves
// where the plugin depends on it (a label put on an issue is made if the repository lacks it). Each call is a line of
// `calls.jsonl`. `state.mode`: offline, auth, limit, forbidden (writes), lost (a creation is done, its answer isn't).
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const folder = process.env.FAKE_GH;
const file = join(folder, "state.json");
const state = JSON.parse(readFileSync(file, "utf8"));
const args = process.argv.slice(2);
appendFileSync(join(folder, "calls.jsonl"), `${JSON.stringify(args)}\n`);

const fail = (code, printed, body) => {
	if (body !== undefined) process.stdout.write(JSON.stringify(body));
	process.stderr.write(printed);
	process.exit(code);
};
const answer = (body) => {
	writeFileSync(file, JSON.stringify(state));
	process.stdout.write(JSON.stringify(body));
	process.exit(0);
};
const http = (status, message) => fail(1, `gh: ${message} (HTTP ${status})`, { message, status: String(status) });

if (args.shift() !== "api") fail(1, "unknown command");
let method;
let path;
const fields = [];
while (args.length > 0) {
	const arg = args.shift();
	if (arg === "--hostname") args.shift();
	else if (arg === "--method") method = args.shift();
	else if (arg === "-f" || arg === "-F") {
		const field = args.shift();
		const at = field.indexOf("=");
		fields.push([field.slice(0, at), field.slice(at + 1)]);
	} else path = arg;
}
method ??= "GET";
const given = Object.fromEntries(fields);

if (state.mode === "offline") fail(1, "error connecting to api.github.com\ncheck your internet connection");
if (state.mode === "auth") fail(4, "To get started with GitHub CLI, please run:  gh auth login");
if (state.mode === "limit") http(403, "API rate limit exceeded for user ID 1.");
if (state.mode === "forbidden" && method !== "GET") http(403, "Resource not accessible by personal access token");

const find = (name) => state.repos[Object.keys(state.repos).find((key) => key.toLowerCase() === name.toLowerCase())];
const nodes = (all) => ({ totalCount: all.length, nodes: all });
const base = (issue) => ({
	number: issue.number,
	title: issue.title,
	state: issue.state,
	url: issue.url,
	updatedAt: issue.updatedAt,
	createdAt: issue.createdAt ?? issue.updatedAt,
	closedAt: issue.state === "CLOSED" ? (issue.closedAt ?? issue.updatedAt) : null,
	author: { login: issue.author },
	labels: nodes(issue.labels.map((name) => ({ name }))),
	timelineItems: nodes((issue.labelled ?? []).map(([createdAt, name]) => ({ createdAt, label: { name } }))),
	blockedBy: nodes(issue.blockedBy ?? []),
	closedByPullRequestsReferences: nodes(issue.pulls ?? []),
});

/** What the map asks: a pull request's files and checks, by `p<number>`. */
const asked = [...(given.query ?? "").matchAll(/p(\d+):pullRequest/g)].map((each) => Number(each[1]));
if (path === "graphql" && state.mode === "heavy" && asked.length > 0)
	fail(1, "gh: Resource limits for this query exceeded.", {
		errors: [{ message: "Resource limits for this query exceeded." }],
	});

const facts = (pull) => ({
	files: nodes((pull.files ?? []).map((path) => ({ path }))),
	commits: nodes([{ commit: { statusCheckRollup: { contexts: nodes(pull.checks ?? []) } } }]),
});
/** The merged ones, the last changed first, by the page. */
function mergedPage(repo, name) {
	const changed = (pull) => pull.updatedAt ?? pull.mergedAt;
	const all = (repo.pulls ?? [])
		.filter((pull) => pull.state === "MERGED")
		.sort((a, b) => Date.parse(changed(b)) - Date.parse(changed(a)));
	const from = Number(given.after ?? 0);
	const size = Number(/pullRequests\(first:(\d+)/.exec(given.query)[1]);
	return {
		pageInfo: { hasNextPage: from + size < all.length, endCursor: String(from + size) },
		nodes: all.slice(from, from + size).map((pull) => ({
			number: pull.number,
			title: pull.title ?? "",
			body: pull.body ?? "",
			mergedAt: pull.mergedAt,
			updatedAt: changed(pull),
			baseRefName: pull.base ?? "main",
			closingIssuesReferences: nodes(
				(pull.closes ?? []).map((each) => {
					const [nameWithOwner, number] = String(each).includes("#") ? each.split("#") : [name, each];
					return { number: Number(number), repository: { nameWithOwner } };
				}),
			),
		})),
	};
}

if (path === "graphql") {
	const name = `${given.owner}/${given.name}`;
	const repo = find(name);
	if (repo === undefined) {
		const message = `Could not resolve to a Repository with the name '${name}'.`;
		fail(1, `gh: ${message}`, { data: { repository: null }, errors: [{ type: "NOT_FOUND", message }] });
	}
	const issue = repo.issues.find((each) => String(each.number) === given.number);
	if (given.number !== undefined && issue === undefined) {
		const message = `Could not resolve to an Issue with the number of ${given.number}.`;
		fail(1, `gh: ${message}`, { data: { repository: { issue: null } }, errors: [{ type: "NOT_FOUND", message }] });
	}
	answer({
		data: {
			repository: {
				nameWithOwner: Object.keys(state.repos).find((key) => key.toLowerCase() === name.toLowerCase()),
				visibility: repo.visibility,
				open: nodes(repo.issues.filter((each) => each.state === "OPEN").map(base)),
				closed: nodes(repo.issues.filter((each) => each.state === "CLOSED").map(base)),
				defaultBranchRef: { name: "main" },
				...(given.query.includes("states:[MERGED]") ? { pullRequests: mergedPage(repo, name) } : {}),
				...Object.fromEntries(
					asked.map((number) => {
						const pull = [...repo.issues.flatMap((each) => each.pulls ?? []), ...(repo.pulls ?? [])].find(
							(each) => each.number === number,
						);
						if (pull === undefined) return [`p${number}`, null];
						return [`p${number}`, { state: pull.state, ...facts(pull) }];
					}),
				),
				...(issue === undefined
					? {}
					: {
							issue: {
								...base(issue),
								body: issue.body,
								comments: nodes(issue.comments ?? []),
								blockedBy: nodes(issue.blockedBy ?? []),
								closedByPullRequestsReferences: nodes(issue.pulls ?? []),
							},
						}),
			},
		},
	});
}

const [, owner, name, what, id, sub, label] = path.split("?")[0].split("/").map(decodeURIComponent);
const repo = find(`${owner}/${name}`);
if (repo === undefined) http(404, "Not Found");
const rest = (issue) => ({
	number: issue.number,
	title: issue.title,
	state: issue.state.toLowerCase(),
	html_url: issue.url,
	body: issue.body,
	updated_at: issue.updatedAt,
	created_at: issue.updatedAt,
	user: { login: issue.author },
	labels: issue.labels.map((each) => ({ name: each })),
	comments: 0,
});
if (what === "labels") repo.labels.includes(id) ? answer({ name: id }) : http(404, "Not Found");
if (what !== "issues") http(404, "Not Found");
if (id === undefined && method === "GET") answer([...repo.issues].reverse().map(rest));
if (id === undefined && method === "POST") {
	const number = Math.max(0, ...repo.issues.map((each) => each.number)) + 1;
	const issue = {
		number,
		title: given.title,
		body: given.body,
		state: "OPEN",
		labels: [],
		author: "octocat",
		url: `https://github.com/${owner}/${name}/issues/${number}`,
		updatedAt: new Date().toISOString(),
	};
	repo.issues.push(issue);
	if (state.mode === "lost") {
		state.mode = "offline";
		writeFileSync(file, JSON.stringify(state));
		fail(1, "read tcp: connection reset by peer");
	}
	answer(rest(issue));
}
const issue = repo.issues.find((each) => String(each.number) === id);
if (issue === undefined) http(404, "Not Found");
if (sub === "labels" && method === "POST") {
	const put = fields.filter(([key]) => key === "labels[]").map(([, value]) => value);
	issue.labels = [...new Set([...issue.labels, ...put])];
	repo.labels = [...new Set([...repo.labels, ...put])];
	answer(issue.labels.map((each) => ({ name: each })));
}
if (sub === "labels" && method === "DELETE") {
	if (!issue.labels.includes(label)) http(404, "Label does not exist");
	issue.labels = issue.labels.filter((each) => each !== label);
	answer([]);
}
if (sub === undefined && method === "PATCH") {
	if (given.title !== undefined) issue.title = given.title;
	if (given.body !== undefined) issue.body = given.body;
	if (given.state !== undefined) issue.state = given.state.toUpperCase();
	answer(rest(issue));
}
http(404, "Not Found");
