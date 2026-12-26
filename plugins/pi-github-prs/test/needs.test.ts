import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { ids, owner, person, refused, testPlugin } from "@earendil-works/pi-roam/v1/testing";
import { PrNeeds } from "../contract.ts";
import { GithubError, type GithubRequest } from "../github.ts";
import { say } from "../messages.ts";
import { FLOCK_MS, LATE_MS, needsOf, standings } from "../needs.ts";
import { ConflictStore, FlockStore } from "../store.ts";
import { EVERY_MS, watching } from "../watch.ts";
import { fakeGh, fakeGithub } from "./fake-github.ts";

const NOW = Date.parse("2026-12-20T12:00:00Z");
const HOUR = 3_600_000;
const ago = (hours: number) => new Date(NOW - hours * HOUR).toISOString();
type Row = Record<string, unknown>;

/** One as GitHub's search gives it: well, unless told. */
const pull = (number: number, more: Row = {}, checks: Row | null = null): Row => ({
	...{ number, title: `Number ${number}`, createdAt: ago(300), updatedAt: ago(2), mergeable: "MERGEABLE" },
	...{ author: { login: "rama" }, repository: { nameWithOwner: "Octocat/example" } },
	...{ latestOpinionatedReviews: { nodes: [] }, timelineItems: { nodes: [] } },
	commits: { nodes: [{ commit: { statusCheckRollup: checks } }] },
	...more,
});
const red = (hours: number) => ({
	state: "FAILURE",
	contexts: {
		nodes: [
			{ conclusion: "SUCCESS", completedAt: ago(hours + 5) },
			{ conclusion: "FAILURE", completedAt: ago(hours) },
			{ state: "ERROR", createdAt: ago(hours - 0.5) },
		],
	},
});
const changes = (hours: number) => ({
	latestOpinionatedReviews: { nodes: [{ state: "CHANGES_REQUESTED", submittedAt: ago(hours) }] },
});
const answers = (mine: readonly (Row | null)[], asked: readonly Row[] = []) => {
	const calls: string[] = [];
	const request: GithubRequest = async ({ endpoint, body }) => {
		calls.push(endpoint);
		assert.match(String(body?.query), /^query/, "only reads");
		return {
			data: { data: { viewer: { login: "Rama" }, mine: { nodes: mine }, asked: { nodes: asked } } },
			hasNext: false,
		};
	};
	return { calls, request };
};
const asServer = (run: (root: Ctx<PiRoamPrincipal>) => Promise<void>) => run({} as Ctx<PiRoamPrincipal>);
const none = { conflicts: new Map<string, number>(), flock: new Set<string>(), now: NOW };

it("tells only those that need the owner, and why, with one request for all", async () => {
	const { calls, request } = answers(
		[
			pull(1),
			pull(2, {}, red(3)),
			pull(3, changes(4), { state: "SUCCESS", contexts: { nodes: [] } }),
			pull(4, { mergeable: "CONFLICTING", ...changes(5) }, red(6)),
			pull(5, {}, { state: "PENDING", contexts: { nodes: [] } }),
			// One this account may not read.
			null,
			{},
		],
		[
			// Its checks are its author's matter.
			pull(6, { author: { login: "ana" }, timelineItems: { nodes: [{ createdAt: ago(1) }] } }, red(2)),
			pull(7, { author: null, mergeable: "CONFLICTING" }),
		],
	);
	const all = await standings(request);
	assert.deepEqual(calls, ["graphql"]);
	const conflicts = new Map([["octocat/example#4", NOW - 2 * HOUR]]);
	assert.deepEqual(
		needsOf(all, { ...none, conflicts }).map(({ number, why, at }) => [number, why, (NOW - at) / HOUR]),
		[
			[2, ["checks"], 3],
			[3, ["changes"], 4],
			[4, ["changes", "conflict", "checks"], 2],
			[6, ["review"], 1],
			[7, ["review"], 300],
		],
	);
});

it("leaves those of a collie's agents alone for a day, and what everybody let be for good", async () => {
	const { request } = answers(
		[
			pull(1, {}, red(23)),
			pull(2, {}, red(25)),
			pull(3, {}, red(LATE_MS / HOUR + 1)),
			pull(4, { mergeable: "CONFLICTING" }),
			pull(5, { mergeable: "CONFLICTING", updatedAt: ago(LATE_MS / HOUR + 1) }),
		],
		// Somebody else's is no agent's: all of them use the owner's account.
		[pull(6, { author: { login: "ana" }, timelineItems: { nodes: [{ createdAt: ago(1) }] } })],
	);
	const all = await standings(request);
	const conflicts = new Map([4, 5].map((n) => [`octocat/example#${n}`, NOW - HOUR]));
	const numbers = (flock: readonly number[]) =>
		needsOf(all, { conflicts, flock: new Set(flock.map((n) => `octocat/example#${n}`)), now: NOW });
	assert.deepEqual(
		numbers([]).map(({ number }) => number),
		[1, 2, 4, 6],
	);
	const flock = numbers([1, 2, 3, 4, 5, 6]);
	assert.deepEqual(
		flock.map(({ number }) => number),
		[2, 6],
	);
	// It is news from when it was a day old.
	assert.equal(flock[0]!.at, NOW - 25 * HOUR + FLOCK_MS);
});

it("asks GitHub once in ten minutes however many ask, and says a failure only when it goes on", async () => {
	let now = NOW;
	let fail: GithubError | undefined;
	const { calls, request } = answers([pull(1, {}, red(3))]);
	const watch = watching({
		request: async (each) => {
			const answer = await request(each);
			if (fail !== undefined) throw fail;
			return answer;
		},
		flock: async () => new Set(),
		conflicts: async () => new Map(),
		now: () => now,
	});
	const look = () => watch(asServer);
	const [one, other] = await Promise.all([look(), look()]);
	assert.deepEqual([one.prs.length, one.late, one.again, calls.length], [1, false, EVERY_MS, 1]);
	assert.deepEqual(other, one);
	now += EVERY_MS - 1;
	await look();
	assert.equal(calls.length, 1);
	fail = new GithubError(say("ghDown"), { status: 502 });
	now += 1;
	const first = await look();
	assert.deepEqual([first.prs.length, first.late, calls.length], [1, false, 2]);
	await look();
	assert.equal(calls.length, 2, "failing asks no more often");
	now += EVERY_MS;
	assert.deepEqual([(await look()).late, calls.length], [true, 3]);
	fail = undefined;
	now += EVERY_MS;
	assert.equal((await look()).late, false);
});

it("is nobody's trouble where there is no gh", async () => {
	const missing = async () => {
		throw new GithubError(say("ghMissing"));
	};
	const watch = watching({
		...{ request: missing, flock: async () => new Set(), conflicts: async () => new Map() },
	});
	const look = () => watch(asServer);
	assert.deepEqual([(await look()).late, (await look()).prs], [false, []]);
});

it("answers its owner alone, without Collies too; and remembers since when one is in conflict", async () => {
	const fake = fakeGithub();
	fake.at.open = [pull(1, { mergeable: "CONFLICTING", updatedAt: new Date().toISOString() })];
	const restore = await fakeGh(fake);
	const host = await testPlugin(fileURLToPath(new URL("../", import.meta.url)), { kind: "server" }, context);
	try {
		const { prs, late } = await host.root(async (ctx) => (await ctx.get(PrNeeds, {})).now({}, ctx), context, {
			principal: await owner(host, context),
		});
		assert.deepEqual([prs.map(({ number, why }) => [number, why]), late], [[[1, ["conflict"]]], false]);
		for (const principal of [
			await person(host, { name: "Not the owner" }, context),
			{ kind: "worker", session: ids.session("test") },
		] satisfies PiRoamPrincipal[])
			await refused(
				host.root((ctx) => ctx.get(PrNeeds, {}), context, { principal }),
				"forbidden",
			);
		const heard = (prs: string[], at: number) =>
			host.root(async (ctx) => {
				const store = await ctx.get(FlockStore, {});
				await store.heard({ prs, at }, ctx);
				return store.all({}, ctx);
			}, context);
		await heard(["a/a#1", "a/a#2"], 10);
		assert.deepEqual(await heard(["a/a#1"], 20), ["a/a#1", "a/a#2"]);
		const many = await heard(
			Array.from({ length: 499 }, (_, n) => `b/b#${n}`),
			30,
		);
		assert.deepEqual([many.length, many.includes("a/a#1"), many.includes("a/a#2")], [500, true, false]);
		const keep = (yes: string[], unknown: string[], at: number) =>
			host.root(async (ctx) => (await ctx.get(ConflictStore, {})).keep({ yes, unknown, at }, ctx), context);
		assert.deepEqual(await keep(["a/a#1", "a/a#2"], [], 10), [
			{ pr: "a/a#1", since: 10 },
			{ pr: "a/a#2", since: 10 },
		]);
		// Not worked out yet: as it was, and one never seen in conflict isn't.
		assert.deepEqual(await keep(["a/a#1"], ["a/a#2", "a/a#3"], 20), [
			{ pr: "a/a#1", since: 10 },
			{ pr: "a/a#2", since: 10 },
		]);
		assert.deepEqual(await keep([], ["a/a#1"], 30), [{ pr: "a/a#1", since: 10 }]);
		assert.deepEqual(await keep(["a/a#2"], [], 40), [{ pr: "a/a#2", since: 40 }]);
	} finally {
		await host.close(context);
		await restore();
	}
});
