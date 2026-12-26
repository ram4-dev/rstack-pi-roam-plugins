// The captain's memory in its panel: the index, a page read, written over the captain's own change, its history and
// back. Run: npm run test:browser (needs a Chromium); `CAPTAINS_BESIDE`: folders of other plugins, a look's for one.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { captainPage } from "./issue-page.ts";

const NOTES = readFileSync(new URL("./memory/notes.md", import.meta.url), "utf8");
const BESIDE = process.env.CAPTAINS_BESIDE?.split(":") ?? [];
const SPANISH = { userAgent: "Mozilla/5.0 Chrome/140", acceptLanguage: "es-AR" };

it("shows the pages, and saves none over another's change unseen", { skip: BROWSER_SKIP }, async () => {
	const page = await captainPage(DESKTOP, ["ok"], {}, BESIDE);
	const { browser, lead } = page;
	const shot = (name: string) => page.shot(`memory-${name}`);
	const has = (selector: string, text = "") =>
		browser.wait(`document.querySelector(${JSON.stringify(selector)})?.innerText.includes(${JSON.stringify(text)})`);
	const revOf = (name: string) =>
		lead(async (book, ctx) => (await book.readPages({ pages: [name] }, ctx)).pages[0]!.rev);
	try {
		await lead((book, ctx) => book.write({ file: "notes", text: NOTES }, ctx));
		await lead(async (book, ctx) =>
			book.editPage(
				{
					page: "servidor",
					rev: await revOf("servidor"),
					about: "Dónde corre la tienda, su versión y cómo reiniciarla",
					when: "se cae, se reinicia o se cambia de versión",
				},
				ctx,
			),
		);
		await lead((book, ctx) =>
			book.putPage(
				{
					page: "ideas",
					text: "Un cliente pide pagar con QR.\n",
					about: "Pedidos de clientes",
					source: "tienda#240",
				},
				ctx,
			),
		);
		for (let n = 1; n <= 12; n++) await lead((book, ctx) => book.issue({ title: `Issue ${n}` }, ctx));
		await lead((book, ctx) => book.start({ name: "Login", brief: "Go.", call: "1" }, ctx));
		await browser.call("Emulation.setUserAgentOverride", SPANISH);
		await page.show();
		await browser.wait(`document.querySelector("[data-captain-tab=memory]") !== null`);
		await browser.settled("[data-captain-logbook]");
		await browser.click("[data-captain-tab=memory]");
		await has("[data-captain-memory]", "Dónde corre la tienda");
		assert.equal(await browser.evaluate(`document.querySelectorAll("[data-captain-page-row]").length`), 14);
		const wide = `[document.querySelector("[data-captain-side]"), ...document.querySelectorAll("[data-captain-tab]")].every((e) => e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().right <= innerWidth)`;
		await shot("index");
		assert.ok(await browser.evaluate(wide), "nothing is wider than the panel");

		await browser.click('[data-captain-page-row="servidor"]');
		await has('[data-captain-page="servidor"]', "faroctl restart tienda");
		await browser.settled("[data-captain-page]");
		await shot("page");
		await browser.click("[data-captain-page-pin-it]");
		await browser.wait(`document.querySelector('[data-captain-page-pin="pinned"]') !== null`);
		await shot("pinned");
		// The captain writes while the person does: nothing is lost unseen.
		await browser.click("[data-captain-page-edit]");
		await browser.wait(`document.querySelector("[data-captain-page-text]") !== null`);
		await browser.type("[data-captain-page-text]", "Lo mío.");
		await lead(async (book, ctx) => {
			const edits = [{ old: "puerto interno 4310", new: "puerto interno 4400" }];
			return book.editPage({ page: "servidor", rev: await revOf("servidor"), edits }, ctx);
		});
		await browser.click("[data-captain-page-save]");
		await has("[data-captain-page-changed]", "4400");
		assert.match((await page.bookWhen(() => true)).notes, /4400/);
		await browser.evaluate(
			`document.querySelector("[data-captain-page-changed]").scrollIntoView({ block: "center" })`,
		);
		await browser.settled("[data-captain-page-changed]");
		await shot("changed");
		await browser.click("[data-captain-page-over]");
		await browser.wait(`document.querySelector("[data-captain-page-history]") !== null`);
		await page.bookWhen(({ notes }) => notes.includes("Lo mío."));

		await browser.click("[data-captain-page-history]");
		await browser.wait(`document.querySelector('[data-captain-versions="4"]') !== null`);
		await browser.click('[data-captain-version="1"]');
		await has("[data-captain-diff]", "4400");
		await shot("history");
		await browser.click("[data-captain-version-back='1']");
		await page.bookWhen(({ notes }) => notes.includes("4400") && !notes.includes("Lo mío."));
		await browser.wait(`document.querySelector('[data-captain-versions="5"]') !== null`);

		// Deleted, it can be brought back.
		await browser.click("[data-captain-page-back-to-list]");
		await browser.click("[data-captain-page-edit]");
		await browser.click("[data-captain-page-delete]");
		await browser.click("[data-captain-pages-gone]");
		assert.doesNotMatch((await page.bookWhen(() => true)).notes, /4400/);
		await browser.click('[data-captain-page-back="servidor"]');
		await page.bookWhen(({ notes }) => notes.includes("4400"));
		await browser.wait(`document.querySelector('[data-captain-page-row="servidor"]') !== null`);

		// A new one, by hand.
		await browser.click("[data-captain-page-new]");
		await browser.type("[data-captain-page-name]", "Envíos gratis");
		await browser.type("[data-captain-page-text]", "Desde 60.000.");
		await browser.click("[data-captain-page-save]");
		await has('[data-captain-page="envios-gratis"]', "Desde 60.000.");
		await browser.click("[data-captain-page-back-to-list]");

		// The rules keep a history too.
		await lead((book, ctx) => book.write({ file: "rules", text: "Uno." }, ctx));
		await lead((book, ctx) => book.write({ file: "rules", text: "Dos." }, ctx));
		await browser.click("[data-captain-tab=setup]");
		await browser.click('[data-captain-file="rules"]');
		await browser.wait(`document.querySelector('[role=dialog] [data-captain-versions="3"]') !== null`);
		await browser.settled("[role=dialog]");
		await shot("rules");
		// Its owner's words and the collie's: neither goes over the other unseen.
		await browser.type("[role=dialog] textarea", "Lo mío.");
		await lead((book, ctx) => book.write({ file: "rules", text: "Tres." }, ctx));
		// Its history grows by a line, which moves the button: pressed only once it is still.
		await browser.wait(`document.querySelector('[role=dialog] [data-captain-versions="4"]') !== null`);
		await browser.settled("[role=dialog]");
		await browser.click("[data-captain-save]");
		await has("[role=dialog] [data-captain-page-changed]", "Tres.");
		assert.equal((await page.bookWhen(() => true)).rules, "Tres.");
		await browser.click("[role=dialog] [data-captain-page-over]");
		await page.bookWhen(({ rules }) => rules.includes("Lo mío."));
		await browser.wait(`document.querySelector("[role=dialog]") === null`);

		await browser.click("[data-captain-tab=memory]");
		await browser.colorScheme("dark");
		await browser.wait(`document.querySelector("[data-captain-memory]") !== null`);
		await browser.settled("[data-captain-memory]");
		await shot("index-dark");
		await browser.size(PHONE);
		await browser.reload();
		await browser.wait(`document.querySelector("[data-captain-panel=plan]") !== null`);
		await browser.click("[data-captain-panel=plan]");
		await browser.click("[data-captain-tab=memory]");
		await has("[data-captain-memory]", "ideas");
		assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"));
		assert.ok(await browser.evaluate(wide), "nor on a phone");
		await shot("phone");
		await browser.click('[data-captain-page-row="ideas"]');
		await has('[data-captain-page="ideas"]', "tienda#240");
		await browser.click("[data-captain-page-edit]");
		await browser.wait(`document.querySelector("[data-captain-page-text]") !== null`);
		await shot("phone-edit");
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});
