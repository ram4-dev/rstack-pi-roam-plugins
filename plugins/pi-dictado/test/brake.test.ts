import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { braked } from "../brake.ts";
import { tokensOf } from "../words.ts";
import { meansTheSame, type Phrase, parse } from "./phrases.ts";

const FILES = ["phrases.txt", "phrases-fresh.txt", "phrases-third.txt", "phrases-fourth.txt"] as const;
const all = (text: string) => tokensOf(text).map(() => "DeleteRestart");
/** The phrases a cleaning of `actions` made say something else. */
const changed = (phrases: readonly Phrase[], actions: (said: string, at: number) => readonly string[]) =>
	phrases.flatMap((phrase, at) => {
		const { text } = braked(phrase.said, actions(phrase.said, at));
		return meansTheSame(phrase, text) ? [] : [`${phrase.said} -> ${text}`];
	});

for (const file of FILES)
	it(`${file}: even a model that would delete everything changes no meaning`, () => {
		const phrases = parse(file);
		assert.ok(phrases.length > 100);
		assert.deepEqual(changed(phrases, all), []);
	});

it("with what ArgenHex's own model answered for the same phrases", () => {
	const answers = JSON.parse(readFileSync(new URL("answers.json", import.meta.url), "utf8")) as Record<string, string>;
	const said: Readonly<Record<string, string>> = {
		K: "Keep",
		F: "DeleteFiller",
		R: "DeleteRestart",
		C: "DeleteCorrection",
	};
	for (const file of FILES) {
		const phrases = parse(file);
		const actions = (text: string) => [...answers[text]!].map((each) => said[each]!);
		assert.deepEqual(changed(phrases, actions), []);
		const loose = phrases.filter((phrase) => phrase.loose.includes(true));
		const cleaned = loose.filter((phrase) => braked(phrase.said, actions(phrase.said)).removed.length > 0);
		assert.ok(cleaned.length / loose.length > 0.6, `${file}: ${cleaned.length} of ${loose.length}`);
	}
});

const cleaned = (text: string) => braked(text, all(text));

it("says what it took, and leaves the text as a person would write it", () => {
	assert.deepEqual(cleaned("Eh, bueno, fijate si, si el worker anda, viste."), {
		text: "Fijate si el worker anda.",
		removed: ["eh", "bueno", "si", "viste"],
	});
	assert.equal(cleaned("La lista, eh, queda larga.").text, "La lista, queda larga.");
	assert.equal(cleaned("Corré  npm test. Eh, y avisame.").text, "Corré  npm test. Y avisame.");
});

it("an order and its opposite stay as said", () => {
	for (const said of [
		"Usá pnpm, no npm.",
		"Mandalo a staging, no, perdón, a producción.",
		"No toques vite, mejor tocá webpack.",
		"No borres el worktree, digo, por las dudas.",
		"El Inbox muestra tres, no cuatro.",
		"Eh.",
	])
		assert.deepEqual(cleaned(said), { text: said, removed: [] });
});

it("an answer that isn't of this text changes nothing", () => {
	const said = "Eh, mandalo.";
	assert.deepEqual(braked(said, ["DeleteFiller"]), { text: said, removed: [] });
});
