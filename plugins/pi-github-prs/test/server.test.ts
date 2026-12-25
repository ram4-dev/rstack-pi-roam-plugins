import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, isChordError, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { ids, owner, person, refused, testPlugin } from "@earendil-works/pi-roam/v1/testing";
import { PrRemote } from "../contract.ts";
import { GithubError, type GithubRequest, github, whyOf } from "../github.ts";
import { english, say } from "../messages.ts";
import { fakeGh, fakeGithub } from "./fake-github.ts";

const REF = { owner: "octocat", repo: "example", number: 127 };
const SHA = "a".repeat(40);
const NEXT = "b".repeat(40);
const BASE = "c".repeat(40);
const PULL = "repos/octocat/example/pulls/127";
const COMMENT_URL = "https://github.com/octocat/example/pull/127#discussion_r100";
const PATCH = "@@ -1,2 +1,2 @@\n context\n-old\n+new";
const ANCHOR = { path: "src/main.ts", line: 2, side: "RIGHT", sha: SHA, body: "Keep the old behavior." } as const;

function pr(sha = SHA, baseSha = BASE) {
	return {
		number: 127,
		title: "Title",
		body: "Description",
		user: { login: "alice" },
		state: "open",
		draft: false,
		base: { ref: "main", sha: baseSha, repo: { full_name: "Octocat/Example" } },
		head: { ref: "topic", sha },
		updated_at: "2026-12-01T00:00:00Z",
		changed_files: 1,
	};
}
function file(patch = PATCH) {
	return { filename: ANCHOR.path, status: "modified", additions: 1, deletions: 1, patch };
}
function review(body: string) {
	return {
		id: 101,
		body,
		user: { login: "reviewer" },
		html_url: COMMENT_URL,
		submitted_at: "2026-12-01T00:00:00Z",
		state: "CHANGES_REQUESTED",
	};
}

it("normalizes reads, follows bounded pagination and never posts on load", async () => {
	const request: GithubRequest = async ({ endpoint, body }) => {
		if (endpoint === "graphql") {
			assert.match(String(body?.query), /^query/);
			const nodes = [{ isResolved: true, isOutdated: false, comments: { nodes: [{ databaseId: 102 }] } }];
			const reviewThreads = { pageInfo: { hasNextPage: false }, nodes };
			const data = { viewer: { login: "rama" }, repository: { pullRequest: { reviewThreads } } };
			return { data: { data }, hasNext: false };
		}
		assert.equal(body, undefined);
		if (endpoint === PULL) return { data: pr(), hasNext: false };
		if (endpoint.startsWith(`${PULL}/files?`)) return { data: [file()], hasNext: false };
		if (endpoint.includes(`/commits/${SHA}/check-runs`)) {
			return {
				data: { check_runs: [{ name: "Lint", conclusion: "failure", details_url: COMMENT_URL }] },
				hasNext: endpoint.endsWith("page=1"),
			};
		}
		if (endpoint.includes(`/commits/${SHA}/status`))
			return {
				data: { statuses: [{ context: "Unit", state: "pending", target_url: "javascript:alert(1)" }] },
				hasNext: false,
			};
		if (endpoint.startsWith(`${PULL}/reviews?`))
			return { data: [review("Please update this."), review("")], hasNext: false };
		if (endpoint.startsWith(`${PULL}/comments?`)) {
			return {
				data: [
					{
						...review("Inline"),
						id: 102,
						created_at: "2026-12-01T01:00:00Z",
						path: ANCHOR.path,
						line: null,
						side: "LEFT",
					},
				],
				hasNext: false,
			};
		}
		assert.match(endpoint, /issues\/127\/comments\?/);
		return { data: [], hasNext: false };
	};
	const snapshot = await github(request).load(REF);
	assert.deepEqual([snapshot.sha, snapshot.viewer], [SHA, "rama"]);
	assert.deepEqual(
		snapshot.comments.map(({ resolved }) => resolved),
		[null, true],
	);
	assert.equal(snapshot.files[0]?.patch, PATCH);
	assert.deepEqual(snapshot.checks, [
		{ name: "Lint", status: "failure", url: COMMENT_URL },
		{ name: "Lint", status: "failure", url: COMMENT_URL },
		{ name: "Unit", status: "pending", url: "" },
	]);
	assert.deepEqual(
		snapshot.comments.map(({ body, path, line, side }) => ({ body, path, line, side })),
		[
			{ body: "Please update this.", path: null, line: null, side: null },
			{ body: "Inline", path: ANCHOR.path, line: null, side: "LEFT" },
		],
	);
	assert.deepEqual(snapshot.warnings, []);
});

it("marks capped lists and omitted patches", async () => {
	let fileRequests = 0;
	const snapshot = await github(async ({ endpoint }) => {
		if (endpoint === PULL) return { data: pr(), hasNext: false };
		if (endpoint.startsWith(`${PULL}/files?`)) {
			if (endpoint.includes("per_page=30")) fileRequests++;
			return { data: [file("+".repeat(220_001))], hasNext: true };
		}
		if (endpoint.includes("check-runs")) return { data: { check_runs: [] }, hasNext: false };
		if (endpoint.includes("/status?")) return { data: { statuses: [] }, hasNext: false };
		return { data: [], hasNext: false };
	}).load(REF);
	assert.equal(fileRequests, 4);
	assert.equal(snapshot.files[0]?.patch, null);
	assert.match(snapshot.warnings.map(english).join("\n"), /changed files limited/);
	assert.match(snapshot.warnings.map(english).join("\n"), /patches were omitted/);
});

it("reads a pull request with two requests at once, and says the same as the long way", async () => {
	const { at, request } = fakeGithub();
	at.checks.push({ name: "slow", conclusion: null, required: false });
	at.threads.push({ id: 502, path: "README.md", line: null, body: "Gone", resolved: true });
	at.reviews.push({ id: 900, body: "Nice", event: "COMMENT", mine: true });
	const asked: string[] = [];
	const quick = await github((each) => {
		asked.push(each.endpoint);
		return request(each);
	}).load(REF);
	assert.deepEqual(asked.sort(), ["graphql", `${PULL}/files?per_page=100&page=1`]);
	const long = await github(async (each) => {
		if (String(each.body?.query).includes("fragment who")) throw new GithubError(say("ghFailed"));
		return request(each);
	}).load(REF);
	const status = (each: typeof long) => each.checks.map(({ name }) => name);
	assert.deepEqual({ ...quick, checks: status(quick) }, { ...long, checks: status(long) });
	assert.deepEqual(
		quick.checks.map((each) => each.status),
		["success", "in_progress"],
	);
});

it("takes the long way when the files are another commit's, and for good when the pull request is too big", async () => {
	const { at, request } = fakeGithub();
	const counted = (change: (data: unknown, endpoint: string) => { data: unknown; hasNext: boolean }) => {
		let quick = 0;
		const api = github(async (each) => {
			if (String(each.body?.query).includes("fragment who")) quick++;
			return change((await request(each)).data, each.endpoint);
		});
		return { api, tries: () => quick };
	};
	const moved = counted((data, endpoint) => ({
		data: endpoint.includes("per_page=100")
			? at.files.map((file) => ({ ...file, contents_url: `https://x.test/?ref=${NEXT}` }))
			: data,
		hasNext: false,
	}));
	for (let i = 0; i < 2; i++) assert.equal((await moved.api.load(REF)).files.length, 2);
	assert.equal(moved.tries(), 2);
	const big = counted((data, endpoint) => ({ data, hasNext: endpoint.includes("per_page=100") }));
	for (let i = 0; i < 2; i++) assert.equal((await big.api.load(REF)).files.length, 2);
	assert.equal(big.tries(), 1);
});

it("the long way asks for what hangs from no commit at once, and for the files of a big one together", async () => {
	const asked: string[] = [];
	const waits: (() => void)[] = [];
	const step = async () => {
		await new Promise((done) => setTimeout(done, 5));
		const round = asked.splice(0);
		for (const go of waits.splice(0)) go();
		return round.map((each) => each.replace(/^repos\/octocat\/example\//, "")).sort();
	};
	const loading = github(async ({ endpoint }) => {
		asked.push(endpoint);
		await new Promise<void>((go) => waits.push(go));
		if (endpoint === PULL) return { data: { ...pr(), changed_files: 75 }, hasNext: false };
		if (endpoint === "graphql") throw new GithubError(say("ghTimeout"));
		if (endpoint.startsWith(`${PULL}/files?`)) return { data: [file()], hasNext: !endpoint.endsWith("page=3") };
		if (endpoint.includes("check-runs")) return { data: { check_runs: [] }, hasNext: false };
		if (endpoint.includes("/status?")) return { data: { statuses: [] }, hasNext: false };
		return { data: [], hasNext: false };
	}).load(REF);
	assert.deepEqual(await step(), ["graphql", "pulls/127/files?per_page=100&page=1"]);
	assert.deepEqual(await step(), [
		"graphql",
		"issues/127/comments?per_page=30&page=1",
		"pulls/127",
		"pulls/127/comments?per_page=30&page=1",
		"pulls/127/reviews?per_page=30&page=1",
	]);
	assert.deepEqual(
		(await step()).filter((each) => each.includes("/files")),
		[1, 2, 3].map((page) => `pulls/127/files?per_page=30&page=${page}`),
	);
	// The PR is read again after its files: what is shown is one commit's.
	assert.deepEqual(await step(), ["pulls/127"]);
	const { files, warnings } = await loading;
	assert.equal(files.length, 3);
	assert.match(warnings.map(english).join(" "), /which review threads are resolved/);
});

it("does not show files of a PR that changed while they were read", async () => {
	let reads = 0;
	const api = github(async ({ endpoint }) => {
		if (endpoint === PULL) return { data: reads++ === 0 ? pr() : pr(NEXT), hasNext: false };
		if (endpoint.includes("check-runs")) return { data: { check_runs: [] }, hasNext: false };
		if (endpoint.includes("/status?")) return { data: { statuses: [] }, hasNext: false };
		return { data: [], hasNext: false };
	});
	await assert.rejects(api.load(REF), /changed while loading/);
});

it("says what is wrong with a number that is no PR, and where a renamed repository went", async () => {
	const none = github(async () => {
		throw new GithubError(say("ghNotFound"), { status: 404 });
	});
	await assert.rejects(none.load(REF), /no pull request octocat\/example#127.*may be an issue/);
	const moved = github(async ({ endpoint }) => {
		const base = { ...pr().base, repo: { full_name: "octocat/renamed" } };
		return { data: endpoint === PULL ? { ...pr(), base } : [], hasNext: false };
	});
	await assert.rejects(moved.load(REF), (error: GithubError) => {
		assert.deepEqual(error.text, say("prMoved", "octocat/renamed", 127));
		return true;
	});
});

it("tells a missing sign-in from a used up limit, no permission and GitHub down", () => {
	const anyone =
		"API rate limit exceeded for 1.2.3.4. (But here's the good news: Authenticated requests get a higher rate limit.)";
	assert.deepEqual(
		[whyOf(403, anyone), whyOf(403, "API rate limit exceeded for user ID 1."), whyOf(403, "Resource not accessible")],
		["ghSignIn", "ghRateLimit", "ghForbidden"],
	);
	assert.deepEqual([whyOf(502, ""), whyOf(undefined, ""), whyOf(404, "")], ["ghDown", "ghFailed", "ghNotFound"]);
});

it("lists the open pull requests once each, the newest change first", async () => {
	const node = (number: number, updatedAt: string) => ({
		...{ number, updatedAt, title: `PR ${number}`, isDraft: false, author: null },
		repository: { nameWithOwner: "octocat/example" },
	});
	const { prs, viewer } = await github(async ({ endpoint, body }) => {
		assert.equal(endpoint, "graphql");
		assert.match(String(body?.query), /^query/);
		const mine = { nodes: [node(1, "2026-01-01"), node(2, "2026-01-03"), null, {}] };
		const repos = { nodes: [node(2, "2026-01-03"), node(3, "2026-01-02")] };
		return { data: { data: { viewer: { login: "rama" }, mine, repos } }, hasNext: false };
	}).recent();
	assert.equal(viewer, "rama");
	assert.deepEqual(
		prs.map(({ number, author }) => [number, author]),
		[
			[2, "Unknown"],
			[3, "Unknown"],
			[1, "Unknown"],
		],
	);
});

it("rejects invalid refs and malformed publish arguments without calling GitHub", async () => {
	const api = github(async () => assert.fail("invalid input must not contact GitHub"));
	for (const ref of [
		{ ...REF, owner: "octocat\n" },
		{ ...REF, repo: "../other" },
		{ ...REF, repo: "repo?foo=bar" },
		{ ...REF, owner: "-o" },
		{ ...REF, number: 1.5 },
		{ ...REF, number: 0 },
	])
		await assert.rejects(api.load(ref), GithubError);
	for (const comment of [
		{ ...ANCHOR, line: null },
		{ ...ANCHOR, line: 0 },
		{ ...ANCHOR, path: "../outside" },
		{ ...ANCHOR, body: " " },
		{ ...ANCHOR, sha: "wrong" },
	])
		await assert.rejects(api.publish({ pr: REF, comment }), GithubError);
});

it("publishes a validated diff anchor using typed, SHA-bound fields, and general comments separately", async () => {
	const sent: Array<[string, unknown]> = [];
	const api = github(async ({ endpoint, body }) => {
		if (body) {
			sent.push([endpoint, body]);
			return { data: { html_url: COMMENT_URL }, hasNext: false };
		}
		return { data: endpoint === PULL ? pr() : [file()], hasNext: false };
	});
	assert.equal(await api.publish({ pr: REF, comment: ANCHOR }), COMMENT_URL);
	assert.equal(
		await api.publish({ pr: REF, comment: { ...ANCHOR, path: null, line: null, side: null } }),
		COMMENT_URL,
	);
	assert.deepEqual(sent, [
		[`${PULL}/comments`, { body: ANCHOR.body, commit_id: SHA, path: ANCHOR.path, line: 2, side: "RIGHT" }],
		["repos/octocat/example/issues/127/comments", { body: ANCHOR.body }],
	]);
});

it("does not write when the head or base is stale, or the line is not verifiable", async () => {
	for (const scenario of [
		{ first: pr(NEXT), latest: pr(), patch: PATCH, line: 2 },
		{ first: pr(), latest: pr(NEXT), patch: PATCH, line: 2 },
		{ first: pr(), latest: pr(SHA, NEXT), patch: PATCH, line: 2 },
		{ first: pr(), latest: pr(), patch: PATCH, line: 3 },
		{ first: pr(), latest: pr(), patch: `${PATCH}\n@@ -9,2 +9,2 @@\n unfinished`, line: 2 },
	]) {
		let reads = 0;
		const api = github(async ({ endpoint, body }) => {
			assert.equal(body, undefined, "no POST");
			return {
				data: endpoint === PULL ? (reads++ === 0 ? scenario.first : scenario.latest) : [file(scenario.patch)],
				hasNext: false,
			};
		});
		await assert.rejects(api.publish({ pr: REF, comment: { ...ANCHOR, line: scenario.line } }), GithubError);
	}
});

it("admits only the owner and returns safe user-facing errors without gh", async () => {
	const root = fileURLToPath(new URL("../", import.meta.url));
	const host = await testPlugin(root, { kind: "server" }, context);
	try {
		const machineOwner = await owner(host, context);
		await host.root(
			async (ctx) => {
				const ref = await ctx.get(PrRemote, {});
				await assert.rejects(ref.load({ ...REF, owner: "bad@owner" }, ctx), (error) => {
					assert.ok(isChordError(error, "invalid"));
					assert.match(error.message, /valid github.com owner/);
					assert.deepEqual(error.details, { message: say("refInvalid"), more: [] });
					return true;
				});
			},
			context,
			{ principal: machineOwner },
		);
		for (const principal of [
			await person(host, { name: "Not the owner" }, context),
			{ kind: "worker", session: ids.session("test") },
			{ kind: "server" },
		] satisfies PiRoamPrincipal[]) {
			await refused(
				host.root((ctx) => ctx.get(PrRemote, {}), context, { principal }),
				"forbidden",
			);
		}
	} finally {
		await host.close(context);
	}
});

it("keeps what it read last, and answers it with no word to GitHub", async () => {
	const fake = fakeGithub();
	const restore = await fakeGh(fake);
	const host = await testPlugin(fileURLToPath(new URL("../", import.meta.url)), { kind: "server" }, context);
	try {
		await host.root(
			async (ctx) => {
				const remote = await ctx.get(PrRemote, {});
				assert.deepEqual([await remote.lastLoad(REF, ctx), await remote.lastRecent({}, ctx)], [null, null]);
				const [loaded, recent] = [await remote.load(REF, ctx), await remote.recent({}, ctx)];
				fake.at.fail = new GithubError(say("ghDown"), { status: 502 });
				await assert.rejects(async () => remote.load(REF, ctx));
				assert.deepEqual(await remote.lastLoad({ ...REF, owner: "Octocat" }, ctx), loaded);
				assert.deepEqual(await remote.lastRecent({}, ctx), recent);
			},
			context,
			{ principal: await owner(host, context) },
		);
	} finally {
		await host.close(context);
		await restore();
	}
});
