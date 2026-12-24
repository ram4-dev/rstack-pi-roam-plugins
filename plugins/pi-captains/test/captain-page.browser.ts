// The section and a captain's screen in a real browser. Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, idOf, ThingsList, until, withTicks } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
/** Other plugins to run beside this one, their folders separated by `:`. */
const BESIDE = process.env.CAPTAINS_BESIDE?.split(":") ?? [];
const TOOLS = "tools.ram4__captains__logbook__";

it("makes a captain from the sidebar and shows it with its crew", { skip: BROWSER_SKIP }, async () => {
	await mkdir(SHOTS, { recursive: true });
	const page = await openPage(
		{ plugins: [ROOT, TEST_MODEL_PROVIDER, ...BESIDE], as: owner, viewport: DESKTOP },
		context,
	);
	const { browser } = page;
	const shot = (name: string) => browser.screenshot(join(SHOTS, `captains-${name}.png`));
	try {
		const pi = await page.server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const provider = await testModelProvider(
			page.server,
			{
				workspace: pi,
				by: page.as,
				script: [
					callAnswer("codemode", {
						code:
							`const { id } = await ${TOOLS}issue({ title: "Login screen" });` +
							`await ${TOOLS}write({ file: "notes", text: "Waiting for Login." });` +
							`return await ${TOOLS}start({ name: "Login", brief: "Build the login.", issue: id });`,
					}),
					"Login is built, 12 tests pass.",
					"Login is ready for you to look at.",
				],
			},
			context,
		);
		await page.server.host.root(async (ctx) => {
			const list = await ctx.get(ThingsList, { workspace: pi, kind: SessionDefaultsKind.name, from: "" });
			const { rows } = await until(list.list, ({ rows }) => rows.length > 0, ctx);
			const thing = idOf(SessionDefaultsKind, rows[0]!)!;
			const defaults = await ctx.get(SessionDefaultsKind.contract, { workspace: pi, thing });
			const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
			await withTicks(defaults, "edit")!.setFields({ model }, ctx);
		}, context);
		await page.open(`/w/${pi}?app=${CodingApp}`);
		await browser.wait(`document.querySelector("[data-captains-new]") !== null`);
		await shot("empty");
		await browser.click("[data-captains-new]");
		await browser.wait(`document.querySelector("[data-captain-make] textarea") !== null`);
		await browser.type("[data-captain-make] textarea", "Ship the login of the mobile app.");
		await browser.wait(
			`document.querySelector("[data-captain-machine]").innerText.includes("dispositivo") || document.querySelector("[data-captain-machine]").innerText.includes("device")`,
		);
		await browser.settled("[data-captain-make]");
		// Its icon in the form's head, changed before it is made; what was typed stays.
		// It starts with a collie, over a colour, both picked anew in the popover, which stays open.
		const face = `document.querySelector("[data-captain-make-icon]").dataset.captainMakeIcon`;
		assert.match(await browser.evaluate(face), /^collie:[a-z]+:[0-9a-f]{6}$/);
		await browser.click("[data-captain-make-icon]");
		await browser.wait(`document.querySelectorAll("[data-captain-pick]").length === 14`);
		await browser.click('[data-captain-pick="mate"]');
		await browser.click('[data-captain-ground="ea6426"]');
		await browser.wait(`${face} === "collie:mate:ea6426"`);
		await browser.settled("[data-captain-icons]");
		await shot("make-collie");
		await browser.evaluate(
			`(() => { const own = document.querySelector("[data-captain-own-ground]"); own.value = "#123abc"; own.dispatchEvent(new Event("change", { bubbles: true })); })()`,
		);
		await browser.wait(`${face} === "collie:mate:123abc"`);
		await browser.click('[data-captain-icons-tab="emojis"]');
		await browser.wait(`document.querySelectorAll("[data-captain-pick]").length > 100`);
		await shot("make-emojis");
		await browser.type("[data-captain-icons] input", "perro");
		await browser.wait(`document.querySelector('[data-captain-pick="emoji:🐶"]') !== null`);
		await browser.click('[data-captain-pick="emoji:🐶"]');
		await browser.wait(`${face} === "emoji:🐶"`);
		await browser.wait(`document.querySelector("[data-captain-icons]") === null`);
		await browser.settled("[data-captain-make]");
		await shot("make-emoji");
		await browser.click("[data-captain-make-icon]");
		await browser.click('[data-captain-icons-tab="icons"]');
		await browser.wait(`document.querySelectorAll("[data-captain-pick]").length > 100`);
		await browser.type("[data-captain-icons] input", "ancla");
		await browser.wait(`document.querySelector("[data-captain-pick]")?.dataset.captainPick === "anchor"`);
		await browser.click('[data-captain-pick="anchor"]');
		await browser.wait(`document.querySelector('[data-captain-make-icon="anchor"]') !== null`);
		await browser.wait(`document.querySelector("[data-captain-icons]") === null`);
		assert.match(await browser.evaluate(`document.querySelector("[data-captain-make] textarea").value`), /login/);
		assert.equal(
			await browser.evaluate(`document.querySelector("[data-captain-make] [data-captain-make-icon]")`),
			null,
		);
		await browser.settled("[data-captain-make]");
		await shot("make");
		const anchor = await browser.evaluate<string>(`document.querySelector("[data-captain-make-icon] svg").innerHTML`);
		await browser.click("[data-things-make-go]");
		await browser.wait(`document.querySelector("[data-captain-screen] [data-coding-session]") !== null`);
		await browser.wait(`document.body.innerText.includes("Login is ready for you to look at.")`);
		await browser.click("[data-captain-tab=crew]");
		await browser.wait(`document.querySelector("[data-captain-logbook]").innerText.includes("12 tests")`);
		// The captain and its crew show in the section, and the captain's place no longer in the tree.
		assert.equal(
			await browser.evaluate(`document.querySelectorAll("[data-captains] [data-captain-crew]").length`),
			1,
		);
		assert.equal(
			await browser.evaluate(
				`[...document.querySelectorAll("[data-coding-places] [data-captain-icon]")].filter((icon) => icon.checkVisibility()).length`,
			),
			0,
		);
		assert.equal(
			await browser.evaluate(`document.querySelector("[data-captains] [data-captain-icon]").innerHTML`),
			anchor,
		);
		// One header, in the window's title row, its controls clear of the page's own.
		assert.ok((await browser.box("[data-captain-change-icon]")).y < 12);
		assert.equal(
			await browser.evaluate(`document.querySelector("[data-coding-session-header]").checkVisibility()`),
			false,
		);
		await browser.click("[data-captain-plan]");
		await browser.wait(`document.querySelector("[data-captain-logbook]") === null`);
		await shot("no-plan");
		await browser.click("[data-captain-plan]");
		await browser.wait(`document.querySelector("[data-captain-logbook]") !== null`);
		// It slides in: a press before it stands still falls beside its tab.
		await browser.settled("[data-captain-logbook]");
		await shot("desktop");
		await browser.click("[data-captain-tab=setup]");
		await browser.click('[data-captain-file="rules"]');
		await browser.wait(`document.querySelector("[role=dialog] textarea") !== null`);
		await browser.type("[role=dialog] textarea", "Ask before merging.");
		await browser.settled("[role=dialog]");
		await shot("rules");
		await browser.click("[data-captain-save]");
		await browser.wait(
			`document.querySelector('[data-captain-file="rules"]').innerText.includes("Ask before merging.")`,
		);
		// Its icon, from the button above its chat, found in Spanish; then from its row's menu.
		await browser.click("[data-captain-change-icon]");
		await browser.wait(`document.querySelectorAll("[data-captain-pick]").length > 100`);
		await browser.settled("[data-captain-icons]");
		await shot("icons");
		await browser.type("[data-captain-icons] input", "cohete");
		await browser.wait(`document.querySelector("[data-captain-pick]")?.dataset.captainPick === "rocket"`);
		await shot("icons-search");
		await browser.click('[data-captain-pick="rocket"]');
		await browser.wait(`document.querySelector("[data-captain-icons]") === null`);
		await browser.wait(
			`document.querySelector("[data-captains] [data-captain-icon]").innerHTML === document.querySelector("[data-captain-change-icon] svg").innerHTML`,
		);
		// A collie again, saved as it is picked, the sheet still open for its colour.
		await browser.click("[data-captain-change-icon]");
		await browser.wait(`document.querySelectorAll("[data-captain-pick]").length > 100`);
		await browser.click('[data-captain-icons-tab="collie"]');
		await browser.click('[data-captain-pick="gorra"]');
		await browser.wait(`document.querySelector('[data-captains] [data-collie="gorra"]') !== null`);
		await browser.settled("[data-captain-icons]");
		await shot("collie-sheet");
		await browser.escape();
		await browser.wait(`document.querySelector("[data-captain-icons]") === null`);
		await browser.evaluate(
			`document.querySelector("[data-captains] [data-coding-row]").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 100, clientY: 125, button: 2 }))`,
		);
		await browser.wait(
			`[...document.querySelectorAll("[role=menuitem]")].some((item) => /avatar/i.test(item.innerText))`,
		);
		await shot("menu");
		await browser.evaluate(
			`[...document.querySelectorAll("[role=menuitem]")].find((item) => /avatar/i.test(item.innerText)).click()`,
		);
		await browser.wait(`document.querySelector('[data-captain-icons]') !== null`);
		await browser.escape();
		await browser.wait(`document.querySelector("[data-captain-icons]") === null`);
		await browser.colorScheme("dark");
		await shot("dark");
		await browser.size(PHONE);
		await browser.reload();
		await browser.wait(`document.querySelector("[data-captain-screen] [data-coding-session]") !== null`);
		await browser.wait(`document.body.innerText.includes("Login is ready for you to look at.")`);
		await shot("phone");
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});
