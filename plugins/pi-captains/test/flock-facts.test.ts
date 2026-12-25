// What the sidebar gets of a flock: enough for each session's sheep, live, of that logbook alone, for who may read it.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { type FlockFact, FlockFacts } from "../contract.ts";
import { type Aboard, as, captain, close, one, open, owner, restart, start, t } from "./world.ts";

beforeEach(() => open());
afterEach(close);

const factsWhen = (who: Aboard, ready: (facts: readonly FlockFact[]) => boolean, thing: string = who.logbook) =>
	t.host.root(
		async (ctx) => {
			const { facts } = await ctx.get(FlockFacts, { workspace: who.home, thing });
			return until(facts, ready, within("the facts", ctx));
		},
		context,
		{ principal: owner },
	);

it("says of each session its role, how its report came and its issues, as they change", async () => {
	const two = await captain("Two");
	const session = await start(one, { role: "verifier" });
	const other = await start(two);
	const reported = (facts: readonly FlockFact[]) => facts.some(({ report }) => report === "answered");
	assert.deepEqual(await factsWhen(one, reported), [{ session, role: "verifier", report: "answered", issues: [] }]);
	assert.deepEqual(
		(await factsWhen(two, reported)).map((each) => each.session),
		[other],
	);

	const issue = await as(one, (book, ctx) => book.issue({ title: "Fix", session, status: "blocked" }, ctx));
	const on = (status: string) => (facts: readonly FlockFact[]) => facts[0]?.issues[0] === status;
	await factsWhen(one, on("blocked"));
	await as(one, (book, ctx) => book.issue({ id: issue.id, status: "done" }, ctx));
	await factsWhen(one, on("done"));
	await restart();
	assert.deepEqual(await factsWhen(one, on("done")), [
		{ session, role: "verifier", report: "answered", issues: ["done"] },
	]);
});

it("is refused to who may not read that logbook there", async () => {
	const two = await captain("Two");
	const get = (workspace: Aboard["home"], thing: string, principal: typeof owner) =>
		t.host.root(async (ctx) => ctx.get(FlockFacts, { workspace, thing }), context, { principal });
	const stranger = { ...owner, person: "somebody-else" as never, name: "Somebody else" };
	await assert.rejects(get(one.home, one.logbook, stranger));
	// A logbook of another place, and no logbook at all.
	await assert.rejects(get(one.home, two.logbook, owner));
	await assert.rejects(get(one.home, "constructor", owner));
});
