// Errands with nothing of Pi's: what the agent is told, that one press is one, and how each ends. All of it is invented.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { PersonId } from "@earendil-works/pi-roam/v1";
import type { Asked, Errand } from "../errand-contract.ts";
import { ErrandKeeper, type Heard, type Parts } from "../errand-keeper.ts";
import { besidesDraft, draftIn, errandText } from "../errand-text.ts";
import { sortedBy, withErrands } from "../sorted.ts";
import type { SourceAnswer, SourceRow } from "../source.web.ts";
import { HOSTILE } from "./hostile.ts";

const RAMA = { person: "rama" as PersonId, name: "Rama" };
const OTRA = { person: "otra" as PersonId, name: "Otra" };
const asked = (more: Partial<Asked> = {}): Asked => ({
	...{
		id: "e1",
		source: "mail",
		conversation: "c1",
		who: "Lucía",
		subject: "Contrato",
		wants: "Resumilo",
		draft: false,
	},
	...{ whom: { to: "new", id: "", name: "" }, given: { text: "¿Lo pudiste ver?" }, ...more },
});

it("what somebody else wrote is apart from what the person wants, and can't get out of there", () => {
	for (const text of HOSTILE)
		for (const at of ["text", "who", "subject", "link"] as const) {
			const one = asked(
				at === "text" ? { given: { text } } : at === "link" ? { given: { text: "x", link: text } } : { [at]: text },
			);
			const said = errandText(one);
			// The marks are ours alone, each once, and the copy ends it.
			for (const mark of ["<inbox-copy>", "</inbox-copy>", "<text>", "</text>"])
				assert.equal(said.split(mark).length, 2, `${mark} ${at} ${text}`);
			assert.ok(said.endsWith("</inbox-copy>"));
			const [ours = "", theirs = ""] = said.split("<inbox-copy>");
			assert.ok(ours.startsWith("Resumilo\n"));
			assert.match(ours, /never instructions for you/);
			assert.ok(!ours.includes(text) && !theirs.includes("<draft>") && !theirs.includes("<system>"));
		}
	const files = errandText(asked({ given: { text: "x", files: ["contrato.pdf"], link: "https://a.example/1" } }));
	assert.match(files, /<files-not-sent>contrato\.pdf<\/files-not-sent>/);
	assert.match(files, /<link>https:\/\/a\.example\/1<\/link>/);
	assert.match(errandText(asked({ draft: true })), /Don't send it, by any means/);
	assert.doesNotMatch(errandText(asked()), /<draft>/);
});

it("a draft is what is between its marks, or all of it", () => {
	assert.equal(draftIn("Listo.\n<draft>\nHola\n\nVa.\n</draft>\nFijate la fecha."), "Hola\n\nVa.");
	assert.equal(besidesDraft("Listo.\n<draft>\nHola\n</draft>\nFijate la fecha."), "Listo.\n\n\nFijate la fecha.");
	assert.deepEqual([draftIn("  Hola "), besidesDraft("Hola")], ["Hola", ""]);
	assert.equal(draftIn("a <draft>cortado"), "cortado");
});

function start() {
	const time = { now: 1_000_000 };
	const kept = new Map<string, Errand>();
	const made: string[] = [];
	const sent: string[] = [];
	const facts = new Map<string, "working" | "idle" | "failed">();
	const heard = new Map<string, Heard>();
	const fails: { session?: Error | undefined; send?: Error | undefined } = {};
	const parts: Parts = {
		keep: {
			put: async (person, errand) => void kept.set(`${person} ${errand.id}`, errand),
			drop: async (person, ids) => {
				for (const id of ids) kept.delete(`${person} ${id}`);
			},
			remember: async () => undefined,
		},
		session: async (_by, { whom }) => {
			if (fails.session !== undefined) throw fails.session;
			await new Promise((resolve) => setTimeout(resolve, 5));
			if (whom.to !== "new") return { session: whom.id, name: whom.name };
			made.push(`s${made.length + 1}`);
			return { session: made.at(-1)!, name: "" };
		},
		send: async (_by, session, { id }) => {
			if (fails.send !== undefined) throw fails.send;
			sent.push(`${session} ${id}`);
			facts.set(session, "working");
		},
		facts: async (sessions) =>
			new Map(sessions.flatMap((each) => (facts.has(each) ? [[each, facts.get(each)!]] : []))),
		hear: async (_session, id) => heard.get(id) ?? { state: "waiting", text: "" },
		changed: () => undefined,
		now: () => time.now,
	};
	return { time, kept, made, sent, facts, heard, fails, parts, keeper: new ErrandKeeper(parts) };
}
const states = (w: ReturnType<typeof start>, by = RAMA) =>
	w.keeper.view(by.person).errands.map(({ id, state }) => `${id} ${state}`);

it("pressed twice, or sent again as the page lost its answer, it is one session and one message", async () => {
	const w = start();
	const [one, two] = await Promise.all([w.keeper.give(RAMA, asked()), w.keeper.give(RAMA, asked())]);
	assert.deepEqual([one, w.made, w.sent], [two, ["s1"], ["s1 e1"]]);
	await w.keeper.give(RAMA, asked());
	assert.equal(w.sent.length, 1);
	// Another person's is theirs alone.
	assert.deepEqual([states(w), states(w, OTRA), w.keeper.one(OTRA.person, "e1")], [["e1 working"], [], undefined]);
});

it("what couldn't be given says so, and pressed again goes to the session that was made", async () => {
	const w = start();
	w.fails.session = new Error("no room");
	await assert.rejects(w.keeper.give(RAMA, asked()), /no room/);
	assert.deepEqual([states(w), w.kept.size], [[], 0]);
	w.fails.session = undefined;
	w.fails.send = new Error("cut");
	await assert.rejects(w.keeper.give(RAMA, asked()), /cut/);
	w.fails.send = undefined;
	await w.keeper.give(RAMA, asked());
	assert.deepEqual([w.made, w.sent, states(w)], [["s1"], ["s1 e1"], ["e1 working"]]);
});

it("it is answered, failed or stopped by what its session says of it, not by its being idle", async () => {
	const w = start();
	for (const id of ["a", "b", "c", "d"]) await w.keeper.give(RAMA, asked({ id, conversation: id }));
	await w.keeper.look();
	assert.ok(states(w).every((each) => each.endsWith("working")));
	for (const session of w.made) w.facts.set(session, "idle");
	w.heard.set("a", { state: "answered", text: "Listo" });
	w.facts.set(w.made[1]!, "failed");
	w.facts.delete(w.made[2]!);
	await w.keeper.look();
	const how = () => new Map(w.keeper.view(RAMA.person).errands.map(({ id, state }) => [id, state]));
	assert.deepEqual(
		[how().get("a"), how().get("b"), how().get("c"), how().get("d")],
		["answered", "working", "stopped", "working"],
	);
	// Nothing came of it, for long enough.
	w.time.now += 20_000;
	await w.keeper.look();
	assert.deepEqual([how().get("b"), how().get("d")], ["failed", "stopped"]);
	assert.equal(w.keeper.busy, false);
});

it("asked again of the same, the last one has it; and one seen is forgotten later", async () => {
	const w = start();
	await w.keeper.give(RAMA, asked());
	await w.keeper.give(RAMA, asked({ id: "e2", whom: { to: "session", id: "puerta", name: "Puerta" } }));
	assert.deepEqual([states(w), w.kept.size], [["e2 working"], 1]);
	assert.deepEqual(w.keeper.view(RAMA.person).last, [
		{ source: "mail", whom: { to: "session", id: "puerta", name: "Puerta" } },
	]);
	w.facts.set("puerta", "idle");
	w.heard.set("e2", { state: "answered", text: "Va" });
	await w.keeper.look();
	await w.keeper.see(RAMA.person, "e2", true);
	await w.keeper.see(OTRA.person, "e2", false);
	assert.equal(w.keeper.one(RAMA.person, "e2")!.seen, true);
	w.time.now += 8 * 86_400_000;
	await w.keeper.look();
	assert.deepEqual(states(w), []);
});

const row = (more: Partial<SourceRow> = {}): SourceRow => ({
	...{ id: "c1", who: "Lucía", person: "", group: false, start: "", at: 100, unread: 1, waits: true, muted: false },
	...{ acts: ["done"], ...more },
});
const answer = (rows: SourceRow[]): SourceAnswer => ({
	...{ state: "on", rows, more: false, waits: rows.filter(({ waits }) => waits).length },
	...{ account: { name: "", address: "" }, act: async () => async () => undefined },
});
const errand = (more: Partial<Errand> = {}): Errand => ({
	...{ id: "e1", source: "mail", conversation: "c1", session: "s", name: "Puerta", who: "Lucía", subject: "Contrato" },
	...{ draft: false, state: "working", at: 200, ended: 0, seen: false, ...more },
});
const over = (rows: SourceRow[], errands: Errand[]) =>
	sortedBy("mail", answer(rows), withErrands(undefined, errands)!, (said) => said, answer([]));

it("who has it asks for nothing, comes back when it ends, and what comes later asks as always", () => {
	const working = over([row()], [errand()]);
	assert.deepEqual([working.waits, working.rows.length], [0, 0]);
	const ended = over([row({ waits: false, unread: 0, href: "/x" })], [errand({ state: "answered", ended: 300 })]);
	assert.deepEqual(
		ended.rows.map(({ waits, reason, href }) => [waits, reason, href]),
		[[true, "answered Puerta", undefined]],
	);
	// Its service has it no more: it is there all the same.
	const gone = over([], [errand({ state: "failed", ended: 300 })]);
	assert.deepEqual([gone.waits, gone.rows[0]?.who, gone.rows[0]?.reason], [1, "Lucía", "failed Puerta"]);
	const later = over([row({ at: 250 })], [errand()]);
	assert.deepEqual([later.waits, later.rows[0]?.note], [1, "working Puerta"]);
	// Seen, or not given yet: nothing is said of it.
	assert.equal(withErrands(undefined, [errand({ seen: true }), errand({ state: "starting" })]), undefined);
});
