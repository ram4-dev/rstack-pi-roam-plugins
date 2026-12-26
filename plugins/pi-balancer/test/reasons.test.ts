// The reasons in Spanish: every one a machine gives has its words, and the copies other plugins show are this same table.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { it } from "node:test";
import { inSpanish } from "../reasons.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

it("is the same table in the plugins that show them", () => {
	for (const plugin of ["pi-captains", "pi-automations", "pi-inbox"]) {
		const copy = `../../${plugin}/balancer-reasons.ts`;
		if (existsSync(new URL(copy, import.meta.url))) assert.equal(read(copy), read("../reasons.ts"), plugin);
	}
});

it("has words for each reason", () => {
	const said: [string, string][] = [
		[
			"5.5 GB of RAM available, needs 6.5: 5 for it and 1.5 left free",
			"5,5 GB de RAM disponibles; hacen falta 6,5: 5 para la sesión y 1,5 libres",
		],
		[
			"1.5 GB of RAM available of 5.5, the rest promised, needs 2.5: 1 for it and 1.5 left free",
			"1,5 GB de RAM disponibles de 5,5, el resto está prometido; hacen falta 2,5: 1 para la sesión y 1,5 libres",
		],
		["7 GB never fit there: it has 8 and keeps 1.5 free", "7 GB no entran nunca: tiene 8 y deja 1,5 libres"],
		["takes other work up to low complexity", "recibe lo demás hasta complejidad baja"],
		["can't open /a/b: no such folder", "no se puede abrir /a/b: no such folder"],
		["mini: paused; oficina: full: 3 of 2 sessions", "mini: en pausa; oficina: llena: 3 de 2 sesiones"],
		[
			"number 2 in the queue: mini: another session waits for it first",
			"número 2 en la cola: mini: otra sesión la espera desde antes",
		],
		[
			"no machine had room for it in 24 h. The last: mini: excluded",
			"ninguna máquina tuvo lugar en 24 h. Lo último: mini: excluida",
		],
		["something nobody foresaw", "something nobody foresaw"],
	];
	for (const [english, spanish] of said) assert.equal(inSpanish(english), spanish);
	// Each reason written in the code, its numbers and names put in.
	const code = ["../choose.ts", "../limits.ts", "../watch.ts"].map(read).join("\n");
	const written = [
		...code.matchAll(/return (?:others \? )?"([a-z][^"]{5,})"|: "(only a|not in dispatch|dispatch\.json was)[^"]*"/g),
	];
	assert.ok(written.length > 5);
	for (const [whole, plain] of written) {
		const reason = plain ?? whole.slice(3, -1);
		assert.notEqual(inSpanish(reason), reason, reason);
	}
});
