// Words looked for in all the pages, and what a changed page has the captain look at in the others.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EMPTY_WIKI, putPage } from "../wiki.ts";
import { FOUND_MAX, type StoredPage } from "../wiki-contract.ts";
import { alsoSaid, findText } from "../wiki-find.ts";

const captain = { by: { kind: "captain", person: null }, at: Date.UTC(2026, 11, 3) } as const;
function pages(texts: Readonly<Record<string, string>>, source?: string): readonly StoredPage[] {
	let wiki = EMPTY_WIKI;
	for (const [page, text] of Object.entries(texts)) {
		const done = putPage(wiki, { page, text, ...(source === undefined ? {} : { source }) }, captain);
		assert.ok("wiki" in done);
		wiki = done.wiki;
	}
	return wiki.pages;
}
const where = (all: readonly StoredPage[], text: string) =>
	findText(all, text).lines.map(({ page, line }) => `${page}:${line}`);

describe("find_text", () => {
	const all = pages({
		tienda: "La tienda corre en faro.\n- Pagos: los aprueba Marta.\n- Puerto 7461.",
		"charla-del-martes": "- Desde enero, los pagos los aprueba Raúl.\n- La cámara del depósito tiene la clave 40-12.",
		clima: "Llovió 17461 veces.\nNada más.",
	});
	it("gives each line with its page, number and day, whatever its case, accents and endings", () => {
		assert.deepEqual(where(all, "CAMARAS del deposito"), ["charla-del-martes:2"]);
		assert.deepEqual(findText(all, "Raul").lines, [
			{
				page: "charla-del-martes",
				line: 1,
				text: "- Desde enero, los pagos los aprueba Raúl.",
				changed: "2026-12-03",
			},
		]);
	});
	it("finds what two pages say of one thing, the page's name being part of its lines", () => {
		assert.deepEqual(where(all, "quién aprueba los pagos de la tienda"), ["tienda:2", "charla-del-martes:1"]);
	});
	it("gives, of two words, the lines beside with one, and not those of every page", () => {
		const two = pages({
			faro: "- Puerto: 7461.\n- 18/11: faro pasó al 7538.\n- Anda bien.",
			otra: "Queda lejos de faro.",
		});
		assert.deepEqual(where(two, "puerto faro"), ["faro:1", "faro:2"]);
	});
	it("takes a number whole, and says nothing where there is nothing", () => {
		assert.deepEqual(where(all, "7461"), ["tienda:3"]);
		assert.deepEqual(where(all, "impresora"), []);
		assert.deepEqual(where(all, "   "), []);
	});
	it("says how many lines it left out, and whose words a line is", () => {
		const many = pages({ larga: "Hay ruido.\n".repeat(FOUND_MAX + 3) }, "x/y#1");
		const { lines, more } = findText(many, "ruido");
		assert.deepEqual([lines.length, more, lines[0]!.sources], [FOUND_MAX, 3, ["x/y#1"]]);
	});
});

describe("what else is said of a change", () => {
	const texts = {
		imprenta: "Imprenta Sol.\n- Cada afiche sale 90 pesos.\n- Entrega en 5 días.",
		gastos: "Del mes.\n- Afiches: 90 pesos cada uno, unos 200.\n- Alquiler: 300 mil.",
		gente: "- Marta: pagos.\n- Raúl: depósito.",
	};
	const [imprenta, ...rest] = pages(texts);
	const after = (text: string) => alsoSaid([imprenta!, ...rest], imprenta, { ...imprenta!, text });
	const at = (text: string) => after(text).map(({ page, line }) => `${page}:${line}`);
	it("is the lines of other pages about the same, whether the old line was changed or one was added", () => {
		assert.deepEqual(at(texts.imprenta.replace("90", "120")), ["gastos:2"]);
		assert.deepEqual(at(`${texts.imprenta}\n- 03/12: cada afiche pasó a 120 pesos.`), ["gastos:2"]);
	});
	it("is not a line that is only alike", () => {
		const alike = pages({ ...texts, sellos: "- Cada sello sale 45 pesos.\n- Entrega en 7 días." });
		const [first] = alike;
		const changed = { ...first!, text: texts.imprenta.replace("90", "120") };
		assert.deepEqual(
			alsoSaid(alike, first, changed).map(({ page }) => page),
			["gastos"],
		);
	});
	it("is nothing where nothing else speaks of it, or what does is up to date", () => {
		assert.deepEqual(at(texts.imprenta.replace("5 días", "9 días")), []);
		assert.deepEqual(at(texts.imprenta), []);
		const fresh = pages({ ...texts, gastos: texts.gastos.replace("90", "120") });
		assert.deepEqual(alsoSaid(fresh, imprenta, { ...imprenta!, text: texts.imprenta.replace("90", "120") }), []);
	});
	it("holds for a new page too", () => {
		const page = { ...imprenta!, key: "new", name: "afiches", text: "Los afiches salen ahora 120 pesos cada uno." };
		assert.deepEqual(
			alsoSaid([imprenta!, ...rest], undefined, page)
				.map(({ page }) => page)
				.sort(),
			["gastos", "imprenta"],
		);
	});
});
