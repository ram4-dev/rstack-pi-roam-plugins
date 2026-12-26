import assert from "node:assert/strict";
import { it } from "node:test";
import { sortedBy, verdictsOf } from "../sorted.ts";
import type { SourceAnswer, SourceRow } from "../source.web.ts";

const row = (id: string, more: Partial<SourceRow> = {}): SourceRow => ({
	...{ id, who: id, person: "", group: false, start: "", at: 10, unread: 1, waits: false, muted: false, acts: [] },
	...more,
});
const answer = (rows: readonly SourceRow[], more: Partial<SourceAnswer> = {}): SourceAnswer => ({
	...{ state: "on", rows, more: false, waits: rows.filter(({ waits }) => waits).length },
	...{ account: { name: "", address: "" }, act: async () => async () => undefined, ...more },
});
const said = (conversation: string, important: boolean, said = "x", at = 10) => ({
	...{ source: "mail", conversation, important, said, at },
});
const words = (said: string) => `<${said}>`;
const waiting = (id: string) => row(id, { waits: true, why: "direct", reason: "regla", acts: ["done"] });

it("raises what matters and takes out what doesn't, in the list and in the number", () => {
	const verdicts = verdictsOf([
		said("a", false, "chatter"),
		said("c", true, "broken"),
		said("d", false),
		said("e", true),
	]);
	const all = answer([waiting("a"), waiting("b"), row("c"), row("d"), row("e", { unread: 0 })]);
	const now = sortedBy("mail", all, verdicts, words).rows;
	assert.deepEqual(
		now.map(({ id, waits, reason, note }) => [id, waits, reason, note]),
		[
			["a", false, undefined, "<chatter>"],
			["b", true, "regla", undefined],
			["c", true, "<broken>", undefined],
			["d", false, undefined, undefined],
			// Read, it needs nothing more.
			["e", false, undefined, undefined],
		],
	);
	assert.deepEqual(now[2]!.acts, ["done"]);
	// Asked only for what waits, 7 of which it gives two.
	const few = answer([waiting("a"), waiting("b")], { waits: 7 });
	const unread = answer([waiting("a"), row("c", { at: 12, first: true }), row("d")]);
	const top = sortedBy("mail", few, verdictsOf([said("a", false), said("c", true, "x", 12)]), words, unread);
	assert.deepEqual([top.rows.map(({ id }) => id), top.waits], [["c", "b"], 7]);
});

it("one with something later isn't known yet, nor one of another service", () => {
	const all = answer([row("a", { ...waiting("a"), at: 11 }), waiting("b")]);
	const now = sortedBy(
		"mail",
		all,
		verdictsOf([said("a", false), { ...said("b", false), source: "whatsapp" }]),
		words,
	);
	assert.deepEqual(now.rows, all.rows);
});

it("a first contact that matters is no longer among those in doubt", () => {
	const first = row("a", { first: true });
	const all = answer([], { firsts: { count: 3, rows: [first, row("b", { first: true })] } });
	const now = sortedBy("mail", all, verdictsOf([said("a", true)]), words, answer([first]));
	assert.deepEqual([now.firsts?.count, now.firsts?.rows.map(({ id }) => id), now.waits], [2, ["b"], 1]);
	assert.equal(now.rows[0]!.first, undefined);
});

it("one that matters is there however many came after it: of what its service gives no more, from what was said", () => {
	const row_ = { who: "Obra", subject: "", start: "@you venís hoy?", group: true };
	const verdicts = verdictsOf([{ ...said("lejos", true, "question"), row: row_ }]);
	const given = answer([row("cerca")], { more: true });
	const top = sortedBy("mail", answer([]), verdicts, words, given);
	assert.deepEqual(
		[top.waits, top.rows.map(({ id, who, start, reason }) => [id, who, start, reason])],
		[1, [["lejos", "Obra", "@you venís hoy?", "<question>"]]],
	);
	// All of it was given, and it isn't among them: it was read meanwhile.
	assert.equal(sortedBy("mail", answer([]), verdicts, words, answer([row("cerca")])).waits, 0);
	// Something later came, and what matters still isn't read.
	const later = sortedBy("mail", answer([row("lejos", { at: 99 })]), verdicts, words);
	assert.equal(later.rows[0]!.waits, true);
});
