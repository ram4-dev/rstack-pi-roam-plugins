// What a model may put in its owner's chat, what it is told when it may not, and in which order its owner looks at it.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EpochMs, PersonId } from "@earendil-works/pi-roam/v1";
import type { Piece, PieceRow } from "../you-contract.ts";
import {
	choicesOf,
	cut,
	groupOf,
	inOrder,
	isSameMatter,
	KINDS,
	type Kind,
	pieceWords,
	readPiece,
} from "../you-pieces.ts";

const files = (...labels: string[]) => labels.map((label, at) => ({ path: `/work/${at}.png`, label }));
/** One of each kind, with only what it needs. */
const ONE: { readonly [kind in Kind]: Record<string, unknown> } = {
	text: { text: "Ya hay tres ovejas en eso." },
	job: { title: "Agenda nueva", stage: "doing" },
	decision: { title: "¿Publico el cobro?", actions: ["Publicar", "Todavía no"] },
	question: { title: "¿Pesos o dólares?", actions: ["Pesos", "Dólares"] },
	choice: { title: "¿Qué logo va?", files: files("Pique", "Cancha") },
	trouble: { title: "Se cayó el cobro" },
	compare: { title: "Así queda la agenda", files: [{ path: "a.png" }, { path: "b.png" }] },
	images: { title: "Las pantallas", files: [{ path: "a.png" }] },
	video: { title: "Reservar en tres toques", files: [{ path: "a.mp4" }] },
	audio: { title: "Tu día, contado", text: "Hoy quedó publicada la agenda." },
	number: {
		title: "Abre más rápido",
		value: "1,2 s",
		series: [
			{ label: "Lun", value: 4.8 },
			{ label: "Hoy", value: 1.2 },
		],
	},
	try: { title: "Ya podés usarla", url: "https://prueba.example/app", actions: ["Abrir la app"] },
};
const given = (kind: Kind, more: Record<string, unknown> = {}) => ({ id: "x", kind, ...ONE[kind], ...more });
const wrongOf = (args: unknown): readonly string[] => {
	const read = readPiece(args);
	return "wrong" in read ? read.wrong : [];
};
const pieceOf = (args: unknown): Piece => {
	const read = readPiece(args);
	assert.ok("piece" in read, JSON.stringify(read));
	return read.piece;
};
/** Asserts that what is wrong with `args` is this alone. */
const refuses = (args: unknown, ...wrong: RegExp[]) => {
	const said = wrongOf(args);
	assert.equal(said.length, wrong.length, JSON.stringify(said));
	for (const [at, each] of wrong.entries()) assert.match(said[at]!, each);
};

describe("what a piece may be", () => {
	it("takes one of each kind as given", () => {
		for (const kind of KINDS) assert.deepEqual(pieceOf(given(kind)), given(kind));
	});

	it("asks for what is missing, all of it at once", () => {
		refuses(undefined, /^kind: one of text, job/);
		refuses({ kind: "html" }, /^kind: one of/);
		refuses({ kind: "job" }, /^id: missing/, /^title: missing/, /^stage: one of idea/);
		refuses({ id: "x", kind: "text" }, /^text: missing/);
		refuses({ id: "x", kind: "audio", title: "Hoy" }, /^text: missing/);
		refuses({ id: "x", kind: "number", title: "Hoy" }, /^value: missing/, /^series: 2 to 8, not 0/);
		refuses({ id: "x", kind: "try", title: "Hoy" }, /^actions: 1, not 0/, /^url: missing/);
	});

	it("counts how many of each", () => {
		const many = (most: number) => Array.from({ length: most }, (_, at) => String(at));
		refuses(given("decision", { actions: ["Sí"] }), /^actions: 2 to 3, not 1/);
		refuses(given("question", { actions: many(4) }), /^actions: 2 to 3, not 4/);
		refuses(given("choice", { files: files(...many(5)) }), /^files: 2 to 4, not 5/);
		refuses(given("compare", { files: files("Antes") }), /^files: 2, not 1/);
		refuses(given("images", { files: files(...many(7)) }), /^files: 1 to 6, not 7/);
		refuses(given("video", { files: files("a", "b") }), /^files: 1, not 2/);
		const bars = many(9).map((label) => ({ label, value: 1 }));
		refuses(given("number", { series: bars }), /^series: 2 to 8, not 9/);
		assert.equal(pieceOf(given("images", { files: files(...many(6)) })).files?.length, 6);
	});

	it("may have one image of what is asked, tried or told", () => {
		for (const kind of ["decision", "question", "try", "trouble", "text"] as const) {
			const image = [{ path: "/work/cobro.png" }];
			assert.deepEqual(pieceOf(given(kind, { files: image })), given(kind, { files: image }));
			assert.deepEqual(pieceOf(given(kind, { files: files("El cobro") })).files, files("El cobro"));
			assert.equal("files" in pieceOf(given(kind, { files: [] })), false);
			refuses(given(kind, { files: files("a", "b") }), /^files: 0 to 1, not 2/);
		}
		for (const kind of ["job", "audio", "number"] as const) refuses(given(kind, { files: files("a") }), /^files: a /);
		// It is no answer of its own.
		assert.deepEqual(choicesOf(pieceOf(given("question", { files: files("Pesos") }))), ["Pesos", "Dólares"]);
	});

	it("counts characters as they are seen", () => {
		const family = "👨‍👩‍👧‍👦";
		assert.equal(pieceOf(given("job", { title: family.repeat(60) })).title, family.repeat(60));
		refuses(given("job", { title: "a".repeat(61) }), /^title: at most 60 characters, not 61/);
		refuses(given("job", { text: "a".repeat(161) }), /^text: at most 160/);
		refuses(given("job", { short: "a".repeat(25) }), /^short: at most 24/);
		assert.equal(pieceOf(given("audio", { text: "a".repeat(400) })).text?.length, 400);
		refuses(given("audio", { text: "a".repeat(401) }), /^text: at most 400/);
		// One letter under a thousand marks is one character, and no title.
		refuses(given("job", { title: `a${"\u0301".repeat(1_000)}` }), /^title: at most 60/);
		assert.equal(cut(`${family}${"a".repeat(9)}`, 5), `${family}aaa…`);
		assert.equal(cut("corto", 5), "corto");
	});

	it("takes one line, without what doesn't show", () => {
		refuses(given("job", { text: "uno\ndos" }), /^text: one line/);
		refuses(given("job", { title: "uno\u2028dos" }), /^title: one line/);
		const { title } = pieceOf(given("job", { title: "  Agenda \u202e\t nueva\u200b\u0007 " }));
		assert.equal(title, "Agenda nueva");
		assert.deepEqual(pieceOf(given("job", { text: "<b>hola</b> & chau" })).text, "<b>hola</b> & chau");
	});

	it("keeps addresses and paths out of what is read", () => {
		for (const text of [
			"Mirá http://prueba.example",
			"Está en www.prueba.example",
			"Entrá a prueba.example/app",
			"Escribile a ana@prueba.example",
			"Corre en 192.0.2.7 ahora",
			"Quedó en /home/ana/logo.svg",
			"Quedó en ~/logo",
			"Está en ./capturas",
			"Mirá src/agenda/lista.tsx",
			"Está en C:\\capturas",
		]) {
			refuses(given("job", { text }), /^text: no addresses or paths/);
			refuses(given("job", { title: text }), /^title: no addresses or paths/);
		}
		refuses(given("question", { actions: ["Sí", "www.no.example"] }), /^actions 2: no addresses/);
		for (const text of [
			"Atiende 24/7",
			"Pesos y/o dólares",
			"Bajó a 1,2 s. Antes 4,8",
			"Listo: va el 3/10",
			"¿Android / iPhone?",
		])
			assert.equal(pieceOf(given("job", { text })).text, text);
		// They have a place of their own.
		assert.equal(pieceOf(given("job", { report: "/work/informe.md" })).report, "/work/informe.md");
	});

	it("opens only https, with nobody's password in it", () => {
		for (const url of [
			"http://prueba.example",
			"javascript:alert(1)",
			"https://ana:clave@prueba.example",
			"prueba",
			"file:///a",
		])
			refuses(given("try", { url }), /^url: an https address/);
	});

	it("refuses what a kind doesn't have, and lets be what was left empty", () => {
		refuses(given("question", { spends: true }), /^spends: a question has none/);
		refuses(given("job", { files: files("a"), url: "https://a.example" }), /^files: a job/, /^url: a job/);
		refuses(given("job", { about: "agenda" }), /^about: only a text/);
		const empty = { files: [], actions: [], url: "", value: null, spends: false, about: "" };
		assert.deepEqual(pieceOf({ ...given("job"), ...empty }), given("job"));
	});

	it("needs answers that can be told apart, and a pick among them", () => {
		refuses(given("decision", { actions: ["Sí", "Sí"] }), /^actions: each a different one/);
		refuses(given("choice", { files: files("Pique", "Pique") }), /^files label: each a different one/);
		refuses(given("choice", { files: [{ path: "a" }, { path: "b", label: "B" }] }), /^files 1 label: missing/);
		refuses(given("choice", { pick: 3 }), /^pick: .* 1 to 2/);
		refuses(given("choice", { pick: 0 }), /^pick/);
		assert.equal(pieceOf(given("choice", { pick: 2 })).pick, 2);
		assert.deepEqual(choicesOf(pieceOf(given("choice"))), ["Pique", "Cancha"]);
		assert.deepEqual(choicesOf(pieceOf(given("try"))), []);
	});

	it("takes an id that can stand in a message, and what a text answers", () => {
		for (const id of ["dos palabras", '"><script', "chat", "/a"]) refuses(given("job", { id }), /^id: letters/);
		assert.equal(pieceOf(given("job", { id: "diseño_2.b" })).id, "diseño_2.b");
		const read = readPiece(given("text", { about: "agenda" }));
		assert.ok("about" in read && read.about === "agenda");
	});

	it("never takes a file for an address, nor something else for a text or a number", () => {
		refuses(
			given("video", { files: [{ path: "https://a.example/v.mp4" }] }),
			/^files 1 path: a file on your machine/,
		);
		refuses(given("job", { title: { html: "x" } }), /^title: a text/);
		refuses(
			given("number", {
				series: [
					{ label: "a", value: "1" },
					{ label: "b", value: Number.NaN },
				],
			}),
			/1 value/,
			/2 value/,
		);
	});
});

const row = (kind: Kind, more: Partial<PieceRow> & { readonly args?: Record<string, unknown> } = {}): PieceRow => {
	const { args, ...rest } = more;
	const at = 1 as EpochMs;
	const piece = pieceOf(given(kind, args));
	return { piece, rev: "1", bornAt: at, changedAt: at, answer: null, seen: false, later: false, ...rest };
};
const ANSWER = { what: "Publicar", person: "p" as PersonId, name: "Ana", at: 1 as EpochMs };

describe("what it is to its owner", () => {
	it("has a group by its kind, its stage and its answer", () => {
		const groups = Object.fromEntries(KINDS.map((kind) => [kind, groupOf(row(kind))]));
		const look = {
			text: "look",
			compare: "look",
			images: "look",
			video: "look",
			audio: "look",
			number: "look",
			try: "look",
		};
		const waits = { decision: "waits", question: "waits", choice: "waits" };
		assert.deepEqual(groups, { ...look, ...waits, job: "state", trouble: "trouble" });
		assert.equal(groupOf(row("decision", { answer: ANSWER })), "state");
		assert.equal(groupOf(row("job", { args: { stage: "stuck" } })), "trouble");
	});

	it("is looked at by group: what waits, what went wrong, what is there to see, how things are", () => {
		const at = (time: number) => ({ bornAt: time as EpochMs, changedAt: time as EpochMs });
		const named = (id: string, kind: Kind, more: Partial<PieceRow> = {}) => row(kind, { ...more, args: { id } });
		const rows = [
			named("state", "job", at(9)),
			named("seen", "video", { ...at(8), seen: true }),
			named("old", "video", at(3)),
			named("new", "images", at(7)),
			named("trouble", "trouble", at(1)),
			named("later", "decision", { ...at(1), later: true }),
			named("question", "question", at(1)),
			named("second", "decision", at(5)),
			named("first", "decision", at(4)),
			named("answered", "decision", { ...at(10), answer: ANSWER }),
		];
		assert.deepEqual(
			inOrder(rows).map(({ piece }) => piece.id),
			["first", "second", "question", "later", "trouble", "new", "old", "seen", "answered", "state"],
		);
	});

	it("is the same matter in other words, and another one with another question", () => {
		const before = pieceOf(given("decision", { text: "Probé 3 pagos." }));
		const same = (more: Record<string, unknown>) => isSameMatter(before, pieceOf(given("decision", more)));
		assert.ok(same({ text: "Probé 5 pagos.", short: "el cobro", report: "a.md" }));
		assert.ok(!same({ title: "¿Lo saco?" }));
		assert.ok(!same({ actions: ["Publicar", "Mañana"] }));
		assert.ok(!same({ spends: true }));
		assert.ok(!isSameMatter(pieceOf(given("job")), pieceOf(given("job", { stage: "ready" }))));
	});

	it("is found by all it says", () => {
		assert.match(pieceWords(row("choice", { answer: { ...ANSWER, what: "Pique" } })), /logo.*Pique.*Cancha.*Pique/);
	});
});
