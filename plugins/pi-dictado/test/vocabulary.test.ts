import assert from "node:assert/strict";
import { it } from "node:test";
import { COMMON_TERMS, withTerms } from "../vocabulary.ts";

const TERMS = [
	...COMMON_TERMS,
	{ write: "Pi Roam", heard: ["pai roum", "Python me"] },
	{ write: "worker", heard: [] },
	{ write: "RStack", heard: ["ar stack"] },
];
const written = (text: string) => withTerms(text, TERMS);

it("writes each word as the person does", () => {
	assert.equal(written("Mergeá la pi ar del Inbox."), "Mergeá la PR del Inbox.");
	assert.equal(written("Cerrá el ISU y el ishú, en pai roum."), "Cerrá el issue y el issue, en Pi Roam.");
	assert.equal(written("El Worker de rstack, Pi-Ar."), "El worker de RStack, PR.");
});

it("touches nothing inside a word, a path, an address or an option", () => {
	for (const text of ["piar", "workers", "src/worker.ts", "--worker", "a@worker.dev", "la pi, ar no", "worker_id"])
		assert.equal(written(text), text);
});

it("no words, no change; one that is all signs is no word", () => {
	assert.equal(withTerms("pi ar", []), "pi ar");
	assert.equal(withTerms("a, b", [{ write: ",", heard: ["…"] }]), "a, b");
});
