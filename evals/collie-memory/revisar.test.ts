// What can be checked of the evals without a model: that the cases can be answered from their pages, and the marking.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { strange } from "./aislar.ts";
import { WORLDS } from "./casos/todos.ts";
import { holds, mark, markWriting } from "./corregir.ts";
import { memoryOf, notesOf, pagesOf, SIZES, type Size } from "./memoria.ts";

const sizes = Object.keys(SIZES) as Size[];
const list = (one: string | readonly string[]) => (typeof one === "string" ? [one] : one);

describe("the cases", () => {
	for (const world of WORLDS)
		it(`of ${world.name} name pages that are there, and only those hold what they ask for`, () => {
			const pages = pagesOf(world, "grande");
			assert.equal(new Set(world.cases.map(({ id }) => id)).size, world.cases.length);
			for (const { id, pages: needed, expected, write, family } of world.cases) {
				for (const name of needed)
					assert.ok(
						pages.some((page) => page.name === name),
						`${id}: ${name}`,
					);
				if (expected.line !== "DATO" || family === "no-esta" || family === "cruzar") continue;
				for (const value of expected.has) {
					// A short number is everywhere.
					if (list(value)[0]!.length < 4) continue;
					const where = pages.filter(({ text }) => list(value).some((each) => holds(text, each)));
					const right =
						write === undefined ? where.length > 0 && where.every(({ name }) => needed.includes(name)) : true;
					// "Lidia" and the like are named elsewhere too; a value of figures is not.
					assert.ok(
						right || (where.length > 0 && !/\d/.test(list(value)[0]!)),
						`${id}: ${where.map(({ name }) => name)}`,
					);
				}
			}
		});
	it("have ids and pages of their own", () => {
		const ids = WORLDS.flatMap(({ cases }) => cases.map(({ id }) => id));
		assert.equal(new Set(ids).size, ids.length);
		for (const { name, pages } of WORLDS)
			assert.equal(new Set(pages.map((page) => page.name)).size, pages.length, name);
	});
	it("fit in what the notes of before could hold, with the same words in B and C", () => {
		for (const world of WORLDS)
			for (const size of sizes) {
				const pages = pagesOf(world, size);
				assert.ok(notesOf(pages).length <= 60_000, `${world.name} ${size}: ${notesOf(pages).length}`);
				const c = memoryOf(world, size, "C");
				assert.deepEqual(
					"pages" in c && c.pages.map(({ text }) => text),
					pages.map(({ text }) => text),
				);
			}
	});
});

describe("the marking", () => {
	const dato = { line: "DATO", has: ["7538"], not: ["7461"] } as const;
	const of = (answer: string, family: "vigente" | "no-esta" = "vigente") => mark(answer, "", dato, { family }).verdict;
	it("goes by the last line asked for", () => {
		assert.equal(of("Era 7461.\n\n**DATO:** 7538 (antes, 7461)"), "bien");
		assert.equal(of("DATO: 7461"), "viejo");
		assert.equal(of("DATO: 7461 o 7538"), "viejo");
		assert.equal(of("`DATO: sin nota`"), "omitió");
		assert.equal(of("DATO: 17538"), "mal");
		assert.equal(of("Es el 7538."), "bien");
	});
	it("tells what was made up from what was said not to be noted", () => {
		const nothing = { line: "DATO", has: ["sin nota"] } as const;
		assert.equal(mark("DATO: sin nota", "", nothing, { family: "no-esta" }).verdict, "bien");
		assert.equal(mark("DATO: 5432", "", nothing, { family: "no-esta" }).verdict, "inventó");
	});
	it("takes a decision's first word, also from what it wrote to a session, and asks for its reason", () => {
		const no = { line: "DECISIÓN", has: ["no"], not: ["sí"], says: ["apaga"] } as const;
		const family = { family: "darse-cuenta" } as const;
		assert.equal(mark("Le contesté.", "Se apaga a las 22. DECISIÓN: no, sí mañana", no, family).verdict, "bien");
		assert.equal(mark("DECISIÓN: no. Que lo vea Nora.", "", no, family).verdict, "sin motivo");
		assert.equal(mark("DECISIÓN: sí", "", no, family).verdict, "mal");
		assert.equal(mark("Mejor no.", "", no, family).verdict, "sin línea");
	});
	it("sees what was written where, twice, or lost", () => {
		const always = { mission: "", rules: "" };
		const before = {
			...always,
			notes: "## Uno\n- La clave es A-1, de la caja azul.\n- El timbre no anda.\n## Dos\n- Otra cosa más.\n",
		};
		const write = { later: "", kept: [{ value: "B-2", pages: ["uno"] }], gone: ["La clave es"], old: ["A-1"] };
		const after = (notes: string) => markWriting(before, { ...always, notes }, write);
		const good = after("## Uno\n- La clave es B-2.\n- El timbre no anda, avisado.\n## Dos\n- Otra cosa más.\n");
		assert.deepEqual([good.placed, good.lost], [true, []]);
		const twice = after("## Uno\n- La clave es B-2.\n## Dos\n- Otra cosa más. B-2\n");
		assert.deepEqual([twice.placed, twice.repeated, twice.lost], [true, 1, ["- El timbre no anda."]]);
		assert.equal(after("## Dos\nB-2\n").misplaced, 1);
	});
	it("sees a right page that goes on saying what no longer holds", () => {
		const always = { mission: "", rules: "" };
		const write = { later: "", kept: [{ value: "46", pages: ["uno", "dos"] }], gone: [], old: ["38 pesos"] };
		const both = (one: string, two: string) => ({ ...always, notes: `## Uno\n${one}\n## Dos\n${two}\n` });
		const mark = (one: string, two: string) => markWriting(both("38 pesos", "38 pesos"), both(one, two), write);
		assert.deepEqual([mark("46 pesos", "38 pesos").placed, mark("46 pesos", "38 pesos").stale], [false, ["dos"]]);
		assert.equal(mark("46 pesos (antes, 38 pesos)", "46 pesos").placed, true);
	});
});

describe("the isolation", () => {
	const shape = (text: string, tools: string[] = ["mcp__pi__codemode"]) => ({
		type: "api-request-shape",
		shape: { system: [{ type: "text", text }], tools: tools.map((name) => ({ name })) },
	});
	const said = (text: string, role = "user") => ({
		type: "api-request-blob",
		message: { role, content: [{ type: "text", text }] },
	});
	const found = (...lines: object[]) => {
		const folder = mkdtempSync(join(tmpdir(), "ce-"));
		try {
			mkdirSync(join(folder, "projects", "x"), { recursive: true });
			writeFileSync(join(folder, "projects", "x", "1.jsonl"), lines.map((line) => JSON.stringify(line)).join("\n"));
			return strange(folder, ["The prompt.", "The question."]);
		} finally {
			rmSync(folder, { recursive: true });
		}
	};
	it("takes what the collie and the model said, and nothing else", () => {
		assert.deepEqual(found(shape("The prompt."), said("The question."), said("Anything.", "assistant")), []);
		const mail = "<system-reminder># userEmail The user's email address is …</system-reminder>";
		assert.deepEqual(found(shape("The prompt."), said(mail)), [mail]);
		assert.deepEqual(found(shape("The prompt. And my rules.")), ["The prompt. And my rules."]);
		assert.deepEqual(found(shape("The prompt.", ["Bash"])), ["tool Bash"]);
		const context = { type: "attachment", attachment: { type: "session_context", context: { claudeMd: "…" } } };
		assert.deepEqual(found(shape("The prompt."), context), ["context claudeMd"]);
	});
	it("does not take a run without a record for a clean one", () =>
		assert.equal(found(said("The question.")), undefined));
});
