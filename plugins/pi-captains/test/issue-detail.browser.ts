// An issue opened from a captain's panel, in a real browser: beside the chat, over the whole screen, on a phone, with
// all its data and with none. Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { captainPage } from "./issue-page.ts";

const REPORT = `The **login** is built.\n\n<img src=x onerror=alert(1)>\n\n| File | Lines |\n| --- | --- |\n| ${"src/a/very/long/path/".repeat(12)} | 12 |`;
const LONG = `Keep a long title readable ${"withoutasinglespace".repeat(12)}`;
const row = (id: string) => `[data-captain-issue-row="${id}"]`;
const text = (selector: string) => `(document.querySelector(${JSON.stringify(selector)})?.innerText ?? "")`;
const shows = (selector: string) => `document.querySelector(${JSON.stringify(selector)})?.checkVisibility() === true`;
/** Whether nothing makes the page or the panel scroll sideways. */
const fits = `document.documentElement.scrollWidth <= innerWidth && (() => { const p = document.querySelector("[data-captain-logbook], [data-captain-issue]").closest("aside"); return p.scrollWidth <= p.clientWidth; })()`;

it("opens an issue beside the chat and over the whole screen", { skip: BROWSER_SKIP }, async () => {
	const page = await captainPage(DESKTOP, [REPORT]);
	const { browser } = page;
	try {
		await page.lead((book, ctx) => book.issue({ title: "Login" }, ctx));
		const { session } = await page.lead((book, ctx) =>
			book.start({ name: "Login crew", brief: "Build it.", issue: 1, call: "1" }, ctx),
		);
		await page.lead((book, ctx) => book.issue({ title: LONG }, ctx));
		await page.bookWhen(({ reports }) => reports.length > 0);
		await page.show();
		await browser.wait(shows(row("1")));
		await browser.wait(shows("[data-captain-screen] [data-coding-session]"));
		await page.shot("list-desktop");
		// What is being typed to the captain stays through all of it.
		const field = "[data-captain-screen] [contenteditable=true], [data-captain-screen] textarea";
		await browser.type(field, "Half a thought");

		await browser.click(row("1"));
		await browser.wait(shows('[data-captain-issue="1"]'));
		await browser.wait(`${text("[data-captain-issue-session]")}.includes("Login crew")`);
		const shown = await browser.evaluate<string>(text("[data-captain-issue]"));
		for (const words of ["#1", "Login", "In progress", "login is built", "<img"])
			assert.ok(shown.includes(words), words);
		assert.equal(await browser.evaluate(`document.querySelector("[data-captain-issue] img")`), null);
		assert.ok(await browser.evaluate(shows("[data-captain-screen] [data-coding-session]")), "the chat stays");
		assert.ok((await browser.box("[data-captain-issue]")).width < 400);
		assert.ok(await browser.evaluate(fits));
		// The keyboard is on the way back.
		assert.ok(await browser.evaluate(`document.activeElement.matches("[data-captain-issue-back]")`));
		await page.shot("detail-desktop");

		await browser.click("[data-captain-issue-full]");
		await browser.wait(shows('[data-captain-issue-full="on"]'));
		assert.ok((await browser.box("[data-captain-issue]")).width > 900);
		await page.shot("detail-full");
		await browser.reload();
		await browser.wait(shows('[data-captain-issue-full="on"]'));
		await browser.click("[data-captain-issue-full]");
		await browser.wait(shows('[data-captain-issue-full="off"]'));
		await browser.wait(shows("[data-captain-screen] [data-coding-session]"));
		await browser.wait(`${text("[data-captain-screen] [data-coding-session]")}.includes("Half a thought")`);

		await browser.click("[data-captain-issue-back]");
		await browser.wait(shows(row("1")));
		assert.ok(await browser.evaluate(`document.activeElement.matches('${row("1")}')`));

		// One no session ever worked on says so; the browser's Back returns to the list.
		await browser.click(row("2"));
		await browser.wait(shows('[data-captain-issue="2"]'));
		assert.match(await browser.evaluate(text("[data-captain-issue]")), /No session is on it/);
		assert.ok(await browser.evaluate(fits));
		await page.shot("detail-no-session");
		await browser.back();
		await browser.wait(shows(row("2")));

		// Its session released: said, with no link to a page that isn't there. This was the empty window.
		await page.lead((book, ctx) => book.letGo({ session }, ctx));
		await browser.click(row("1"));
		await browser.wait(shows('[data-captain-issue-session="released"]'));
		assert.match(await browser.evaluate(text("[data-captain-issue]")), /login is built/);
		await page.shot("detail-released");
		// An issue that isn't there says so too.
		const at = await browser.evaluate<string>(`location.pathname + location.search`);
		await page.open(at.replace("/issue/1", "/issue/99"));
		await browser.wait(`${text('[data-captain-issue="99"]')}.includes("not in the logbook")`);
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});

it("takes the width there is on a phone", { skip: BROWSER_SKIP }, async () => {
	const page = await captainPage(PHONE, [REPORT]);
	const { browser } = page;
	try {
		await page.lead((book, ctx) => book.issue({ title: LONG }, ctx));
		await page.lead((book, ctx) => book.start({ name: "Login crew", brief: "Build it.", issue: 1, call: "1" }, ctx));
		await page.bookWhen(({ reports }) => reports.length > 0);
		await page.show();
		await browser.wait(shows("[data-captain-panel=plan]"));
		await browser.click("[data-captain-panel=plan]");
		await browser.wait(shows(row("1")));
		await page.shot("list-phone");
		await browser.click(row("1"));
		await browser.wait(`${text("[data-captain-issue]")}.includes("login is built")`);
		await browser.wait(`${text("[data-captain-issue-session]")}.includes("Login crew")`);
		assert.ok((await browser.box("[data-captain-issue]")).width > 330);
		assert.equal(await browser.evaluate(`document.querySelector("[data-captain-issue-full]")`), null);
		assert.ok(await browser.evaluate(fits));
		await page.shot("detail-phone");
		await browser.click("[data-captain-issue-back]");
		await browser.wait(shows(row("1")));
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});
