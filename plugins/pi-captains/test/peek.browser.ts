// The hidden panel looked at from the window's edge, as the sidebar is from the other one. PLUGINS_BESIDE names other
// plugins to run with it (their folders separated by `:`), a pull request's panel among them where it is GitHub PRs.
// Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, PHONE, type Viewport } from "@earendil-works/pi-roam/v1/testing";
import { captainPage } from "./issue-page.ts";

const LONG = Array.from({ length: 60 }, (_, at) => `Paragraph ${at} has a few words to read, not many.`).join("\n\n");
const PR = "https://github.com/octocat/example/pull/127";
const SIDE = "document.querySelector('[data-captain-side]')";
const EDGE = "document.querySelector('[data-captain-edge]')";
const PLAN = "[data-captain-plan]";
const BESIDE = process.env.PLUGINS_BESIDE?.split(":") ?? [];
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function start(viewport: Viewport, hide = true) {
	const page = await captainPage(viewport, [`${LONG}\n\nLast: ${PR}`], { mission: "Say it all." }, BESIDE);
	const { browser } = page;
	await browser.call("Emulation.setEmulatedMedia", {
		features: [{ name: "prefers-color-scheme", value: "dark" }],
	});
	await page.lead((book, ctx) => book.issue({ title: "Login" }, ctx));
	await page.show();
	await browser.wait(`document.body.innerText.includes("Last:")`);
	const move = (x: number, y: number, buttons = 0) =>
		browser.call("Input.dispatchMouseEvent", {
			type: "mouseMoved",
			...{ x, y, buttons, button: buttons === 0 ? "none" : "left" },
		});
	const { width } = viewport;
	const side = (state: "peeking" | "shown" | "none") =>
		browser.wait(
			state === "none"
				? `${SIDE} === null`
				: `${SIDE}?.dataset.captainSide === "${state}" && ${SIDE}.style.transform === ""`,
		);
	if (hide) {
		await browser.click(PLAN);
		await side("none");
		await move(600, 400);
	}
	return {
		...page,
		move,
		side,
		/** Comes to the edge as a hand does, and rests there. */
		async edge() {
			await move(width - 60, 420);
			await move(width - 2, 420);
			await side("peeking");
			await move(width - 120, 420);
		},
		out: () => move(620, 400),
		/** Still away a good while after. */
		async stays(state: "peeking" | "none") {
			await wait(600);
			await side(state);
		},
		/** Where the chat stands and what of it is read. */
		chat: () =>
			browser.evaluate(`(() => {
				const chat = document.querySelector("[data-coding-session]").getBoundingClientRect();
				const row = [...document.querySelectorAll("[data-transcript-markdown] p")].find((p) => p.getBoundingClientRect().top > 200);
				const { x, y } = row.getBoundingClientRect();
				return [chat.x, chat.width, row.innerText, x, y].join();
			})()`),
	};
}

it(
	"comes over the still chat at the edge and goes as the mouse does; the button fixes it",
	{ skip: BROWSER_SKIP },
	async () => {
		const page = await start(DESKTOP);
		const { browser, move, side, edge, out, stays, chat, shot } = page;
		try {
			const still = await chat();
			await edge();
			assert.equal(await chat(), still, "the chat did not move");
			const box = await browser.box("[data-captain-side]");
			assert.deepEqual([box.x, box.width], [DESKTOP.width - 352, 352]);
			assert.equal(await browser.evaluate(`${SIDE}.inert`), false);
			await shot("peek");
			await out();
			await side("none");
			assert.equal(await chat(), still);

			// Passing over it, or with a button down, brings nothing; nor does the chat's scrollbar, which is beside it.
			await move(DESKTOP.width - 2, 420);
			await wait(40);
			await move(DESKTOP.width - 80, 420);
			await stays("none");
			await move(DESKTOP.width - 2, 420, 1);
			await stays("none");
			await out();
			const free = await browser.evaluate<number>(
				`${EDGE}.getBoundingClientRect().left - document.querySelector("[data-pane=transcript] [data-transcript-scroller]").getBoundingClientRect().right`,
			);
			assert.ok(free >= 0, `${free} px`);

			// Back at the edge while it leaves, it turns where it is.
			await edge();
			await out();
			await wait(60);
			await move(DESKTOP.width - 2, 420);
			await side("peeking");

			// A reload remembers only that it isn't fixed.
			await browser.reload();
			await browser.wait(`document.body.innerText.includes("Last:")`);
			await out();
			await stays("none");

			await edge();
			await browser.click(PLAN);
			await side("shown");
			await out();
			await wait(400);
			await side("shown");
			assert.equal(await browser.evaluate(EDGE), null);
			const fixed = await browser.box("[data-coding-session]");
			assert.equal(fixed.x + fixed.width, DESKTOP.width - 352, "it has its place");
			await shot("fixed");
			await browser.click(PLAN);
			await side("none");
			// A press on the edge fixes it too, as the sidebar's.
			await browser.click("[data-captain-edge]");
			await side("shown");
			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close(context);
		}
	},
);

it("stays while it is used, and Escape takes it away", { skip: BROWSER_SKIP }, async () => {
	const page = await start(DESKTOP);
	const { browser, move, side, edge, out, stays, chat, shot } = page;
	try {
		const still = await chat();
		// An issue opened in it: read with the mouse elsewhere, and it is not fixed by that.
		await edge();
		await browser.click('[data-captain-issue-row="1"]');
		await browser.wait(`document.querySelector('[data-captain-issue="1"]') !== null`);
		await out();
		await stays("peeking");
		assert.equal(await chat(), still, "the chat did not move");
		await shot("peek-issue");
		// The whole screen and back is still the same look.
		await browser.click("[data-captain-issue-full]");
		await browser.wait(`document.querySelector('[data-captain-issue-full="on"]') !== null`);
		assert.equal(await browser.evaluate(EDGE), null);
		await browser.escape();
		await browser.wait(`document.querySelector('[data-captain-issue-full="off"]') !== null`);
		await side("peeking");
		await browser.escape();
		await side("none");
		await out();
		await stays("none");
		// Found again where it was; only looked at, it takes nothing from who is writing, and goes.
		const field = "[data-composer-field] [contenteditable]";
		await browser.type(field, "Half a thought");
		await edge();
		await browser.wait(`document.querySelector('[data-captain-issue="1"]') !== null`);
		assert.ok(await browser.evaluate(`document.activeElement.matches("${field}")`));
		await out();
		await side("none");
		await edge();
		await browser.click("[data-captain-issue-back]");
		await browser.wait(`document.querySelector('[data-captain-issue-row="1"]') !== null`);
		await browser.evaluate("document.activeElement.blur()");
		await out();
		await side("none");

		// A file of its own, written in a dialog over the page.
		await edge();
		await browser.click("[data-captain-tab=setup]");
		await browser.click('[data-captain-file="rules"]');
		await browser.wait(`document.querySelector("[role=dialog] textarea") !== null`);
		await browser.type("[role=dialog] textarea", "Ask before merging.");
		await out();
		await stays("peeking");
		await browser.click("[data-captain-save]");
		await browser.wait(`document.querySelector("[role=dialog]") === null`);
		await side("peeking");
		await browser.escape();
		await side("none");

		// A menu of its own.
		await edge();
		await browser.evaluate(
			`[...document.querySelectorAll("[data-captain-side] button")].findLast((each) => each.innerText.includes("Flock size"))?.setAttribute("data-limit", "")`,
		);
		await browser.click("[data-limit]");
		await browser.wait(`document.querySelector('[role="menu"], [role="listbox"]') !== null`);
		await out();
		await stays("peeking");
		await browser.escape();
		await browser.wait(`document.querySelector('[role="menu"], [role="listbox"]') === null`);
		await browser.evaluate("document.activeElement.blur()");
		await side("none");

		// Dragging out of it, until the button is up.
		await edge();
		await browser.call("Input.dispatchMouseEvent", {
			type: "mousePressed",
			...{ x: DESKTOP.width - 200, y: 85, button: "left", buttons: 1, clickCount: 1 },
		});
		await move(700, 300, 1);
		await stays("peeking");
		await browser.call("Input.dispatchMouseEvent", {
			type: "mouseReleased",
			...{ x: 700, y: 300, button: "left", buttons: 0, clickCount: 1 },
		});
		await browser.evaluate("document.activeElement.blur()");
		await side("none");

		await browser.call("Emulation.setEmulatedMedia", {
			features: [{ name: "prefers-reduced-motion", value: "reduce" }],
		});
		await move(DESKTOP.width - 2, 420);
		await browser.wait(`${SIDE} !== null`);
		assert.equal(await browser.evaluate(`${SIDE}.style.transform`), "");
		await out();
		await side("none");
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});

it("is not at the edge where something else is", { skip: BROWSER_SKIP }, async () => {
	const page = await start(DESKTOP);
	const { browser, move, side, edge, out, stays, shot } = page;
	const rest = async () => {
		await move(DESKTOP.width - 60, 420);
		await move(DESKTOP.width - 2, 420);
		await stays("none");
		await out();
	};
	try {
		await browser.click("[data-coding-add]");
		const files = `[...document.querySelectorAll("[data-coding-add-menu] [role=menuitem]")].find((each) => each.innerText.includes("Files"))`;
		await browser.wait(`${files} !== undefined`);
		await browser.evaluate(`${files}.click()`);
		await browser.wait(`document.querySelector("[data-pane-body][data-pane*=files]") !== null`);
		await rest();
		if (await browser.evaluate(`document.querySelector("[data-side-full-button]") !== null`)) {
			await browser.click("[data-side-full-button]");
			await browser.wait(`document.querySelector("[data-side-full]") !== null`);
			await rest();
			await browser.wait("history.state?.roamSheet !== undefined");
			await browser.click("[data-side-full-button]");
			await browser.wait(`document.querySelector("[data-side-full]") === null`);
		}
		await browser.click("[data-pane-close]");
		await browser.wait(`document.querySelector("[data-pane-body][data-pane*=files]") === null`);

		if (await browser.evaluate(`document.querySelector("[data-open-pr]") !== null`)) {
			await browser.click(`[data-transcript-markdown] a[href="${PR}"]`);
			await browser.wait(`document.querySelector("[data-pr-dock=beside]") !== null`);
			await rest();
			const end = await browser.evaluate<number>(`${EDGE}.getBoundingClientRect().right`);
			await move(end - 2, 420);
			await stays("none");
			await shot("peek-pr");
			await browser.click("[data-pr-close]");
			await browser.wait(`document.querySelector("[data-pr-dock]") === null`);
			// One opened from the panel itself opens whole, and the panel leaves it the place.
			await page.lead((book, ctx) => book.issue({ title: `See ${PR}` }, ctx));
			await edge();
			await browser.click('[data-captain-issue-row="2"]');
			await browser.wait(`document.querySelector('[data-captain-issue="2"] h2') !== null`);
			const at = await browser.evaluate<{ x: number; y: number }>(`(() => {
				const range = document.createRange();
				const text = document.querySelector('[data-captain-issue="2"] h2').firstChild;
				range.setStart(text, 12);
				range.setEnd(text, 13);
				const { x, y } = range.getBoundingClientRect();
				return { x: x + 2, y: y + 8 };
			})()`);
			for (const type of ["mousePressed", "mouseReleased"])
				await browser.call("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
			await browser.wait(`document.querySelector("[data-pr-dock=beside]") !== null`);
			await out();
			await side("none");
			assert.ok(await browser.evaluate(`document.querySelector("[data-pr-dock=beside]") !== null`));
			await browser.click("[data-pr-close]");
		}
		await edge();
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});

it("does not exist for a finger", { skip: BROWSER_SKIP }, async () => {
	const page = await start(PHONE, false);
	try {
		assert.equal(await page.browser.evaluate(EDGE), null);
		assert.equal(await page.browser.evaluate(SIDE), null);
		// A wide screen worked by touch: nothing to press by mistake at its edge.
		await page.browser.size({ width: 1180, height: 820, phone: true });
		await page.browser.wait(`document.querySelector("${PLAN}") !== null`);
		await page.browser.click(PLAN);
		await page.side("none");
		assert.equal(await page.browser.evaluate(`${EDGE}.checkVisibility()`), false);
	} finally {
		await page.close(context);
	}
});
