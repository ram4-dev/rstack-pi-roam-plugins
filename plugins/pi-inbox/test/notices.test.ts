// What was put aside, what several services say about the same, and a program that repeats itself.
import assert from "node:assert/strict";
import { it } from "node:test";
import { EVER } from "../kept.ts";
import { grouped, once, Patience, putOf, quieted } from "../notices.ts";
import { FIRST } from "../services.ts";
import type { SourceAnswer, SourceRow } from "../source.web.ts";

const row = (id: string, more: Partial<SourceRow> = {}): SourceRow => ({
	...{
		id,
		who: id,
		person: "",
		group: false,
		start: "",
		at: 10,
		unread: 1,
		waits: true,
		muted: false,
		acts: ["done"],
	},
	...more,
});
const answer = (rows: readonly SourceRow[], more = 0): SourceAnswer => ({
	...{ state: "on", rows, more: false, waits: rows.filter(({ waits }) => waits).length + more },
	...{ account: { name: "", address: "" }, act: async () => async () => undefined },
});
const ids = ({ rows }: SourceAnswer) => rows.map(({ id }) => id);

it("what was put aside asks again only with something later", () => {
	const all = answer([row("a", { why: "agent" }), row("b"), row("c", { at: 99, mark: 5 })], 2);
	const now = quieted("s", all, [putOf("s", row("a")), { key: "s c", at: 5 }, { key: "otro b", at: EVER }], "abierto");
	assert.equal(now.waits, 3, "b, and the two that aren't in sight");
	const [a, b, c] = now.rows;
	assert.deepEqual([a!.waits, a!.unread, a!.note, a!.also, a!.why], [false, 0, "abierto", ["unread"], undefined]);
	assert.deepEqual([b!.waits, c!.waits], [true, false]);
	assert.equal(quieted("s", answer([row("a", { at: 11 })]), [{ key: "s a", at: 10 }]).waits, 1);
	assert.equal(quieted("s", answer([row("c", { at: 100, mark: 6 })]), [{ key: "s c", at: 5 }]).waits, 1);
});

it("of a session that asks and also answered, one row; and done with it, both are", () => {
	const about = "session:1";
	const given = {
		agents: answer([row("p1", { about }), row("p2", { about }), row("p3", { about: "session:2" })]),
		sessions: answer([row("1", { about, at: 20 }), row("3", { about: "session:3" })]),
		automations: answer([row("auto", { about: "session:3" })]),
		mail: answer([row("m")]),
	};
	const now = once(given, FIRST);
	assert.deepEqual(Object.values(now).map(ids), [["p1", "p2", "p3"], ["3"], [], ["m"]], "two questions are two");
	assert.deepEqual(
		Object.values(now).map(({ waits }) => waits),
		[3, 1, 0, 1],
	);
	assert.deepEqual((now.sessions!.rows[0] as { same?: unknown }).same, [{ key: "automations auto", at: 10 }]);
	// What asks for nothing any more doesn't hide what does.
	const quiet = quieted("agents", given.agents, [
		{ key: "agents p1", at: EVER },
		{ key: "agents p2", at: EVER },
	]);
	const then = once({ ...given, agents: quiet }, FIRST);
	assert.deepEqual([ids(then.agents!), ids(then.sessions!)], [["p3"], ["1", "3"]]);
	const alone = { mail: given.mail };
	assert.equal(once(alone, FIRST), alone);
});

it("three of one origin are one, and people never are", () => {
	const rows = [
		{ ...row("1", { origin: "avisos@x.example" }), source: "mail" },
		{ ...row("2"), source: "mail" },
		{ ...row("3", { origin: "avisos@x.example" }), source: "mail" },
		{ ...row("4", { origin: "avisos@x.example" }), source: "mail" },
		{ ...row("5", { origin: "otra@x.example" }), source: "mail" },
		{ ...row("6", { origin: "otra@x.example" }), source: "mail" },
	];
	const of = (all: ReturnType<typeof grouped<(typeof rows)[number]>>) =>
		all.map(({ rows }) => rows.map(({ id }) => id));
	assert.deepEqual(of(grouped(rows)), [["1", "3", "4"], ["2"], ["5"], ["6"]]);
	assert.deepEqual(of(grouped(rows, ({ id }) => (id === "4" ? "ayer" : "hoy"))).length, 6, "of one day");
});

it("says the same whatever comes first, and shows nothing that another may say better until it does", () => {
	const about = "session:s1";
	const question = answer([row("q", { about })]);
	const answered = answer([row("s1", { about, at: 50 }), row("s2", { about: "session:s2" })]);
	const mail = answer([row("m")]);
	const whole = { agents: question, sessions: answered, mail };
	const shown = (all: Record<string, SourceAnswer>) =>
		Object.entries(all)
			.flatMap(([source, each]) => each.rows.map(({ id }) => `${source} ${id}`))
			.sort();
	for (const order of [
		["agents", "sessions", "mail"],
		["mail", "sessions", "agents"],
		["sessions", "agents", "mail"],
	] as const) {
		const all = Object.fromEntries(order.map((source) => [source, whole[source]]));
		assert.deepEqual(shown(once(all, FIRST)), ["agents q", "mail m", "sessions s2"], order.join());
	}
	// The questions aren't known yet: what is of a session waits, in the list and in the number, and a mail doesn't.
	const early = once({ sessions: answered, mail }, FIRST, ["agents"]);
	assert.deepEqual([shown(early), early.sessions!.waits, early.mail!.waits], [["mail m"], 0, 1]);
	// One that would only say it worse keeps nothing back.
	assert.deepEqual(shown(once(whole, FIRST, ["automations", "mail"])), ["agents q", "mail m", "sessions s2"]);
	assert.deepEqual(shown(once({ sessions: answered }, FIRST, [])), ["sessions s1", "sessions s2"]);
});

it("one that says nothing is waited for once, though the list is opened again; one that answered, again", () => {
	const patience = new Patience();
	const all = ["agents", "sessions"];
	assert.deepEqual(patience.waited(["agents"], 0), ["agents"]);
	assert.equal(patience.heard(all, ["agents"], 0), 5_001);
	// Opened again 3 s later: only what is left of it.
	assert.equal(patience.heard(all, ["agents"], 3_000), 2_001);
	assert.deepEqual(patience.waited(["agents"], 5_000), []);
	assert.equal(patience.heard(all, ["agents"], 60_000), undefined);
	patience.heard(all, [], 61_000);
	assert.equal(patience.heard(all, ["agents"], 70_000), 5_001);
});
