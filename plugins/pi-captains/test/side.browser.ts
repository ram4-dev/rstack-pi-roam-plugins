// The panel beside a captain's chat, hidden and shown: it slides as the sidebar does, the chat keeps its place,
// and the choice stays. Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { captainPage } from "./issue-page.ts";

const LONG = Array.from({ length: 60 }, (_, at) => `Paragraph ${at} has a few words to read, not many.`).join("\n\n");
const SIDE = "document.querySelector('[data-captain-side]')";
const PLAN = "[data-captain-plan]";
/** Presses the button and answers what is seen, frame by frame, until nothing moves. */
const PRESS = `(async () => {
	const chat = document.querySelector("[data-coding-session]");
	const row = [...document.querySelectorAll("[data-transcript-markdown] p")].find((p) => p.getBoundingClientRect().top > 200);
	const at = () => row.getBoundingClientRect();
	const [top, left] = [at().top, at().left];
	const frames = [];
	const start = performance.now();
	document.querySelector("${PLAN}").click();
	let inert = false;
	for (let still = 0, last = ""; still < 12; ) {
		await new Promise(requestAnimationFrame);
		const side = ${SIDE};
		inert ||= side?.inert === true;
		const seen = Math.round(innerWidth - (side?.getBoundingClientRect().left ?? innerWidth));
		const now = { side: Math.max(0, seen), room: chat.offsetWidth, text: Math.round(at().left - left) };
		still = JSON.stringify(now) === last ? still + 1 : 0;
		if (still === 0) frames.push({ ms: Math.round(performance.now() - start), ...now });
		last = JSON.stringify(now);
	}
	return { frames, inert, jump: Math.round(at().top - top), there: ${SIDE} !== null };
})()`;
type Slid = {
	frames: { ms: number; side: number; room: number; text: number }[];
	inert: boolean;
	jump: number;
	there: boolean;
};

it("slides away and back, keeps the chat's place, and is remembered", { skip: BROWSER_SKIP }, async () => {
	const page = await captainPage(DESKTOP, [LONG], { mission: "Say it all." });
	const { browser } = page;
	const press = () => browser.evaluate<Slid>(PRESS);
	try {
		await page.lead((book, ctx) => book.issue({ title: "Login" }, ctx));
		await page.show();
		await browser.wait(`document.body.innerText.includes("Paragraph 59")`);
		await browser.wait(`document.querySelector('[data-captain-issue-row="1"]') !== null`);
		assert.equal(await browser.evaluate(`${SIDE}.style.transform`), "", "it opens in place");

		const away = await press();
		assert.ok(away.inert, "nothing in it takes the focus as it leaves");
		assert.equal(away.there, false, "and nothing is left once away");
		assert.ok(Math.abs(away.jump) <= 2, `the chat moved ${away.jump} px`);
		const back = await press();
		assert.ok(back.there && !back.inert);
		assert.ok(Math.abs(back.jump) <= 2, `the chat moved ${back.jump} px`);
		for (const [name, { frames }] of Object.entries({ away, back })) {
			const between = frames.filter(({ side }) => side > 2 && side < 350);
			assert.ok(between.length >= 4, `${name} has steps: ${JSON.stringify(frames)}`);
			assert.ok(frames.at(-1)!.ms < 700, name);
			assert.equal(new Set(frames.map(({ room }) => room)).size, 1, `${name}: the chat is laid out once`);
			// The text goes with it, never ahead: it starts where it was and does not turn back.
			const texts = frames.map(({ text }) => text);
			const way = Math.sign(texts.at(-1)!);
			assert.ok(Math.abs(texts[0]!) < Math.max(12, Math.abs(texts.at(-1)!) / 2), `${name}: ${texts}`);
			for (const [at, text] of texts.entries())
				assert.ok(at === 0 || (text - texts[at - 1]!) * way >= -1, `${name}: ${texts}`);
		}

		// Half way and back: it turns where it is.
		await browser.evaluate(
			`(async () => { const b = document.querySelector("${PLAN}"); b.click(); await new Promise((r) => setTimeout(r, 60)); b.click(); })()`,
		);
		await browser.wait(`${SIDE}?.dataset.captainSide === "shown" && ${SIDE}.style.transform === ""`);
		assert.equal(await browser.evaluate(`${SIDE}.getBoundingClientRect().width`), 352);

		// With an issue open, over the whole screen and hidden: the same button.
		await browser.click('[data-captain-issue-row="1"]');
		await browser.wait(`document.querySelector('[data-captain-issue="1"]') !== null`);
		await browser.click("[data-captain-issue-full]");
		await browser.wait(`document.querySelector('[data-captain-issue-full="on"]') !== null`);
		assert.ok((await browser.box('[data-captain-issue="1"]')).width > 900);
		// Its button, Escape and Back all return, and none goes further.
		for (const leave of [() => browser.escape(), () => browser.back()]) {
			await leave();
			await browser.wait(`document.querySelector('[data-captain-issue-full="off"]') !== null`);
			await browser.click("[data-captain-issue-full]");
			await browser.wait(`document.querySelector('[data-captain-issue-full="on"]') !== null`);
		}
		await browser.click("[data-captain-issue-full]");
		await browser.wait(`document.querySelector('[data-captain-issue-full="off"]') !== null`);
		assert.equal(await browser.evaluate(`${SIDE}.getBoundingClientRect().width`), 352, "back in its place at once");
		await browser.click(PLAN);
		await browser.wait(`${SIDE} === null`);
		await page.shot("side-hidden");
		await browser.reload();
		await browser.wait(`document.body.innerText.includes("Paragraph 59")`);
		assert.equal(await browser.evaluate(SIDE), null, "a reload keeps it hidden");
		await browser.click(PLAN);
		await browser.wait(`document.querySelector('[data-captain-issue="1"]')?.checkVisibility() === true`);

		await browser.call("Emulation.setEmulatedMedia", {
			features: [{ name: "prefers-reduced-motion", value: "reduce" }],
		});
		for (const there of [false, true]) {
			const { frames, there: is } = await press();
			assert.equal(is, there);
			assert.deepEqual(
				frames.filter(({ side }) => side > 2 && side < 350),
				[],
				"nothing slides under reduced motion",
			);
		}
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});

it("on a phone is still a tab, whatever the desktop hid", { skip: BROWSER_SKIP }, async () => {
	const page = await captainPage(PHONE, [LONG]);
	const { browser } = page;
	try {
		await page.show();
		await browser.wait(`document.querySelector("[data-captain-panel=plan]") !== null`);
		assert.equal(await browser.evaluate(SIDE), null);
		await browser.click("[data-captain-panel=plan]");
		await browser.wait(`document.querySelector("[data-captain-logbook]")?.checkVisibility() === true`);
		assert.equal((await browser.box("[data-captain-side]")).width, PHONE.width);
		assert.equal(await browser.evaluate(`document.querySelector("[data-coding-session]")`), null);
		await page.shot("side-phone");
		await browser.evaluate(`document.querySelector("[data-captain-panel=plan]").previousElementSibling.click()`);
		await browser.wait(`${SIDE} === null && document.querySelector("[data-coding-session]") !== null`);
		assert.deepEqual(
			browser.errors.filter((each) => !each.includes('reads "tracker"')),
			[],
		);
	} finally {
		await page.close(context);
	}
});
