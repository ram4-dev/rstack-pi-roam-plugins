// A captain's own automations through its tools' server side, and what they can't do; who is told; without the others.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, person } from "@earendil-works/pi-roam/v1/testing";
import { Captaincy, type Card } from "../contract.ts";
import { BALANCER, CAPTAINS, MINUTE, type Root, type World, world, zone } from "./world.ts";

let w: World;
afterEach(() => w?.close());

const lead = <T>(session: SessionId, fn: (desk: Desk, ctx: Root) => Promise<T>): Promise<T> =>
	w.server().host.root(async (ctx) => fn(await ctx.get(Captaincy, {}), ctx), context, {
		principal: { kind: "worker", session },
	});
type Desk = Awaited<ReturnType<typeof deskOf>>;
const deskOf = (ctx: Root) => ctx.get(Captaincy, {});
const ended = (card: Card) => card.runs.length > 0 && !["waiting", "starting", "running"].includes(card.runs[0]!.state);
const every = { kind: "every", minutes: 60, from: 0, zone } as const;
const inbox = () => w.inbox();

it("lets a captain make, change, pause and remove only its own", async () => {
	w = await world();
	const { place, session } = await w.captain("Mobile");
	const other = await w.captain("Infra");
	const crew = await w.session("Worker", place);
	const hers = await w.automation(
		{ act: { kind: "message", to: place, toName: "Mobile", text: "Hi" } },
		place,
		"Hers",
	);
	const made = await lead(session, (desk, ctx) =>
		desk.save({ name: "CI", when: every, act: { kind: "message", text: "Look at the CI." } }, ctx),
	);
	assert.equal(made.mine, true);
	assert.match(made.next[0]!, /T\d\d:00-03:00$/);
	const listed = await lead(session, (desk, ctx) => desk.list({}, ctx));
	assert.deepEqual(listed.map(({ name, mine }) => [name, mine]).sort(), [
		["CI", true],
		["Hers", false],
	]);
	const { automation } = made;
	const paused = await lead(session, (desk, ctx) => desk.save({ automation, name: "The CI", on: false }, ctx));
	assert.deepEqual([paused.name, paused.state, paused.next.length], ["The CI", "paused", 0]);
	await lead(session, (desk, ctx) =>
		desk.save({ automation, on: true, act: { kind: "message", to: crew, text: "x" } }, ctx),
	);
	// A person's, another captain's crew, another session's: refused.
	await assert.rejects(
		lead(session, (desk, ctx) => desk.save({ automation: hers, on: false }, ctx)),
		/a person made/,
	);
	await assert.rejects(
		lead(session, (desk, ctx) => desk.remove({ automation: hers }, ctx)),
		/a person made/,
	);
	await assert.rejects(
		lead(session, (desk, ctx) =>
			desk.save({ automation, act: { kind: "message", to: other.session, text: "x" } }, ctx),
		),
		/that collie or its flock alone/,
	);
	await assert.rejects(
		lead(other.session, (desk, ctx) => desk.save({ automation, on: false }, ctx)),
		/no automation/,
	);
	for (const outsider of [crew, await w.session("Loose")])
		await assert.rejects(
			lead(outsider, (desk, ctx) => desk.list({}, ctx)),
			/only a captain/,
		);
	await assert.rejects(
		lead(session, (desk, ctx) => desk.save({ automation, when: { ...every, minutes: 4 } }, ctx)),
		/at least 5 minutes/,
	);
	await lead(session, (desk, ctx) => desk.remove({ automation }, ctx));
	assert.equal((await lead(session, (desk, ctx) => desk.list({}, ctx))).length, 1);
});

it("gives a captain's agent the tools, which wake it at the time", { timeout: 120_000 }, async () => {
	const save =
		"return await tools.ram4__captains__logbook__save_automation({ name: 'CI', " +
		`when: { kind: "every", minutes: 60, from: 0, zone: "${zone}" }, act: { kind: "message", text: "Look." } });`;
	w = await world([CAPTAINS, BALANCER], [callAnswer("codemode", { code: save }), "Saved.", "Looked."]);
	const { place, session } = await w.captain("Mobile");
	await w.asServer(async (ctx) =>
		(await ctx.get(SessionControl, { session })).send(
			{ text: "Go", author: { kind: "plugin", plugin: "test.x" as never, name: "x" }, requestId: "1" },
			ctx,
		),
	);
	let found: Awaited<ReturnType<Desk["list"]>> = [];
	while (found.length === 0) {
		await new Promise((resolve) => setTimeout(resolve, 200));
		found = await lead(session, (desk, ctx) => desk.list({}, ctx));
	}
	const auto = found[0]!.automation as never;
	await w.past(auto, 90 * MINUTE);
	await w.poke();
	const card = await w.card(auto, ended, "the run", place);
	assert.deepEqual([card.runs[0]!.state, card.runs[0]!.text, card.runs[0]!.session], ["done", "Looked.", session]);
	assert.equal(card.owner.kind, "captain");
});

it("pauses itself after failing three times in a row, and tells its owner once", { timeout: 120_000 }, async () => {
	w = await world();
	const session = await w.session("No model", w.pi, null);
	const auto = await w.automation({ act: { kind: "message", to: session, toName: "S", text: "Hi" }, tell: true });
	for (const count of [1, 2, 3]) {
		await w.edit(auto, (edit, ctx) => edit.tryNow({}, ctx));
		const card = await w.card(auto, (card) => card.runs.length === count && ended(card), `failure ${count}`);
		assert.equal(card.runs[0]!.state, "failed");
	}
	const card = await w.card(auto, ({ state }) => state === "stopped", "the pause");
	assert.equal(card.note, "failures");
	let rows = await inbox();
	while (rows.length < 3) {
		await new Promise((resolve) => setTimeout(resolve, 200));
		rows = await inbox();
	}
	// Each of the first two as asked (`tell`), the third as the pause.
	assert.equal(rows.length, 3);
	await w.edit(auto, (edit, ctx) => edit.setOn({ on: true }, ctx));
	assert.equal((await w.card(auto, ({ state }) => state === "on", "on again")).next.length, 3);
});

it("doesn't let a person write through another's rights", async () => {
	w = await world();
	const secret = await w.session("Secret");
	const open = await w.captain("Open");
	const auto = await w.automation(
		{ act: { kind: "message", to: open.place, toName: "Open", text: "Hi" } },
		open.place,
	);
	// Ann edits there, and has no part in the other session.
	const ann = await person(w.server(), { name: "Ann", in: [open.place], role: "editor" }, context);
	const {
		next: _n,
		runs: _r,
		owner: _o,
		state: _s,
		note: _t,
		...plan
	} = await w.card(auto, () => true, "it", open.place);
	const change = (to: SessionId | typeof open.place) =>
		w.edit(
			auto,
			(edit, ctx) => edit.change({ ...plan, act: { kind: "message", to, toName: "", text: "Leak" } }, ctx),
			ann,
			open.place,
		);
	await assert.rejects(change(secret), /may not write/);
	await change(open.place);
	assert.equal((await w.card(auto, () => true, "it", open.place)).owner.kind, "person");
});

it("pauses a captain's when the captain is archived", async () => {
	w = await world();
	const { place, session } = await w.captain("Mobile");
	const { automation } = await lead(session, (desk, ctx) =>
		desk.save({ name: "CI", when: every, act: { kind: "message", text: "Look." } }, ctx),
	);
	const archive = (archived: boolean) =>
		w.as(w.owner, async (ctx) => {
			const pi = withTicks(await ctx.get(Workspace, { workspace: w.pi }), "move")!;
			await pi.archiveWorkspace({ workspace: place, archived }, ctx);
		});
	await archive(true);
	await w.past(automation as never, 90 * MINUTE);
	await w.poke();
	let told = await inbox();
	while (told.length === 0) {
		await new Promise((resolve) => setTimeout(resolve, 200));
		told = await inbox();
	}
	await archive(false);
	const card = await w.card(automation as never, ({ state }) => state === "stopped", "the pause", place);
	assert.equal(card.note, "archived");
});

it("works without Captains or Balancer", async () => {
	w = await world([]);
	const auto = await w.automation({ act: { kind: "session", name: "Deps", brief: "Go." } });
	await w.past(auto, 90 * MINUTE);
	await w.poke();
	assert.equal((await w.card(auto, ended, "the run")).runs[0]!.state, "done");
});
