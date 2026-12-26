// What each one does in the Lobby's field: every row of the README's two tables, and which wins where several hold.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type CollieFacts, CROWD, collieMove, leftOut, SLEEPS_AFTER, sheepMove } from "../lobby-moves.ts";
import { SHEEP, type Sheep } from "../sheep.ts";

describe("a sheep in the field", () => {
	it("does what its drawing says, each of them", () => {
		const table: Record<Sheep, string> = {
			casco: "herded",
			lentes: "herded",
			soporte: "herded",
			minera: "herded",
			clasica: "herded",
			campana: "front",
			negra: "apart",
			esquilada: "pen",
			pastando: "grazes",
			dormida: "lies",
		};
		for (const sheep of SHEEP) assert.equal(sheepMove(sheep), table[sheep], sheep);
	});

	it("only stands there while its state can't be read", () => assert.equal(sheepMove(undefined), "stands"));

	it("is left out of a crowd only when it does nothing: never one that waits or failed", () => {
		const out = SHEEP.filter((sheep) => leftOut(sheepMove(sheep), CROWD + 1));
		assert.deepEqual(out.sort(), ["dormida", "pastando"]);
		assert.equal(leftOut("stands", CROWD + 1), false);
		// 14 collies of 10 sheep are drawn whole.
		assert.deepEqual(
			SHEEP.filter((sheep) => leftOut(sheepMove(sheep), 140)),
			[],
		);
		assert.equal(leftOut("grazes", CROWD), false);
	});
});

describe("a collie in the field", () => {
	const NOW = 1_800_000_000_000;
	const QUIET: CollieFacts = { asks: false, status: "idle", herds: false, changedAt: NOW - 1000 };
	const does = (move: string, facts: Partial<CollieFacts>) =>
		assert.equal(collieMove({ ...QUIET, ...facts }, NOW), move, JSON.stringify(facts));
	const LONG_AGO = NOW - SLEEPS_AFTER;

	it("herds the ones at work, whatever it does itself", () => {
		for (const status of ["idle", "unread", "working", "failed", undefined] as const)
			does("herds", { herds: true, status });
		does("herds", { herds: true, changedAt: LONG_AGO });
	});

	it("comes to the front while it waits for whoever looks, also with sheep at work", () => {
		does("front", { asks: true });
		does("front", { asks: true, herds: true, status: "working" });
		does("front", { asks: true, changedAt: LONG_AGO });
	});

	it("is on its feet at its own work", () => {
		does("alert", { status: "working" });
		does("alert", { status: "working", changedAt: LONG_AGO });
	});

	it("sits while it is quiet, and sleeps once nothing changed for an hour", () => {
		does("sits", {});
		does("sits", { status: "unread" });
		does("sits", { changedAt: LONG_AGO + 1 });
		does("sleeps", { changedAt: LONG_AGO });
		does("sleeps", { status: "unread", changedAt: LONG_AGO });
	});

	it("never sleeps on a failure, nor where its state can't be known", () => {
		does("sits", { status: "failed", changedAt: LONG_AGO });
		does("sits", { status: undefined, changedAt: LONG_AGO });
	});
});
