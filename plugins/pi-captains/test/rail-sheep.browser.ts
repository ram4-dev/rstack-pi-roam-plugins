// The flock in the sidebar, in a real browser: each session under its collie starts with the sheep the panel gives it,
// said in words, with no second mark for the same; and what 30 of them cost. SHEEP_LOOK as in sheep.browser.ts.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, MyMarks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { ReadAt, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, type Browser, DESKTOP, PHONE, SHOTS, type Viewport } from "@earendil-works/pi-roam/v1/testing";
import { APP, BESIDE, FLOCK, flockGithub, startFlock } from "./flock.ts";
import { captainPage } from "./issue-page.ts";

const ROWS = `[...document.querySelectorAll("[data-captains] [data-captain-crew]")]`;
const named = (name: string) =>
	`${ROWS}.find((row) => row.querySelector("[data-coding-row-name]").innerText === "${name}")`;
const RIGHT = `${ROWS}.length === ${FLOCK.length} && ${JSON.stringify(FLOCK.map(({ name, sheep }) => [name, sheep]))}.every(([name, sheep]) => ${ROWS}.some((row) => row.querySelector("[data-coding-row-name]").innerText === name && row.dataset.captainSheep === sheep))`;
const FOLDED = "[data-captains] [data-coding-fold][aria-expanded=false]";

/** As most screens are: two pixels to one. */
const sharp = (browser: Browser, { width, height, phone }: Viewport) =>
	browser.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: phone });

async function unfold(browser: Browser): Promise<void> {
	await browser.wait(`document.querySelector("[data-captains] [data-coding-fold]") !== null`);
	if (await browser.evaluate<boolean>(`document.querySelector("${FOLDED}") !== null`)) await browser.click(FOLDED);
}

const TALL = { ...DESKTOP, height: 760 };

it("starts each session's row with its sheep, and marks nothing twice", { skip: BROWSER_SKIP }, async () => {
	const github = flockGithub();
	const page = await captainPage(TALL, ["ok"], { repos: [APP] }, BESIDE);
	const { browser, server } = page;
	const shot = (name: string) =>
		browser.screenshot(join(SHOTS, `rail-sheep-${BESIDE.length === 0 ? "pi" : "ram4"}-${name}.png`));
	try {
		await startFlock(page);
		// An answer its reader hasn't seen: they saw the session before it.
		const texts = (await page.lead((book, ctx) => book.listCrew({}, ctx))).find(({ name }) => /portada/.test(name))!;
		await server.host.root(
			async (ctx) => {
				const marks = await ctx.get(MyMarks, {});
				await marks.set({ workspace: texts.session, row: texts.session, mark: ReadAt.name, value: 1 }, ctx);
			},
			context,
			{ principal: page.as },
		);
		// A session of no collie: nothing of it changes.
		await server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const by = { kind: "person", person: page.as.person } as const;
			await makeWorkspace(
				things,
				SessionWorkspace,
				{ workspace: await things.pi({}, ctx), name: "Suelta", input: {}, by },
				ctx,
			);
		}, context);
		await page.show();
		await sharp(browser, TALL);
		await unfold(browser);
		const seen = () =>
			browser.evaluate<
				{ name: string; sheep: string; says: string; hover: string; marks: string[]; time: boolean }[]
			>(
				`${ROWS}.map((row) => ({
					name: row.querySelector("[data-coding-row-name]").innerText,
					sheep: row.dataset.captainSheep,
					says: row.querySelector("[data-flock-sheep]").getAttribute("aria-label"),
					hover: row.title,
					marks: [...row.querySelectorAll("[data-session-mark]")].map((mark) => mark.dataset.sessionMark),
					time: row.querySelector("[data-coding-session-time]") !== null,
				}))`,
			);
		await browser.wait(RIGHT).catch(async (error) => {
			throw new Error(JSON.stringify(await seen()), { cause: error });
		});
		for (const { name, sheep, says, hover, marks, time } of await seen()) {
			const made = FLOCK.find((each) => each.name === name)!;
			assert.match(
				sheep === "negra" ? says.split(":")[0]! : says,
				sheep === "pastando" ? /^(Libre|Free) / : made.says,
			);
			assert.equal(hover, says);
			// Pi's mark only for an answer not read, which no sheep says; at work, no time to read as since when.
			assert.ok(
				marks.every((mark) => mark === "unread"),
				`${name}: ${marks}`,
			);
			const works = ["casco", "lentes", "soporte", "minera", "clasica"].includes(sheep);
			if (works) assert.ok(!time && marks.length === 0, name);
			if (sheep === "pastando") assert.deepEqual(marks, ["unread"]);
		}
		// Why it failed is said too.
		assert.match((await seen()).find(({ sheep }) => sheep === "negra")!.says, /: ./);
		// The names start where the collie's does; the row is hardly taller than the drawing; it is all there.
		const boxes = await browser.evaluate<{ name: number; tall: number; wide: number; url: string }[]>(
			`${ROWS}.map((row) => { const s = row.querySelector("[data-flock-sheep]"); return {
				name: row.querySelector("[data-coding-row-name]").getBoundingClientRect().left,
				tall: row.offsetHeight, wide: s.offsetWidth, url: getComputedStyle(s).backgroundImage }; })`,
		);
		const own = await browser.evaluate<number>(
			`document.querySelector("[data-captain] > div [data-coding-row-name]").getBoundingClientRect().left`,
		);
		assert.equal(new Set(boxes.map(({ url }) => url)).size, FLOCK.length);
		for (const { name, tall, wide } of boxes)
			assert.ok(Math.abs(name - own) < 1 && tall === 38 && wide === 36, `${name} ${own} ${tall} ${wide}`);
		// Red only on what waits for whoever looks.
		const edges = await browser.evaluate<[string, string][]>(
			`${ROWS}.map((row) => [row.dataset.captainSheep, getComputedStyle(row, "::before").content])`,
		);
		for (const [sheep, edge] of edges) assert.equal(edge !== "none", sheep === "campana", sheep);
		// The one of no collie is as it was: no sheep, its time.
		assert.deepEqual(
			await browser.evaluate(
				`(() => { const row = [...document.querySelectorAll("[data-coding-places] li")].find((each) => each.innerText.includes("Suelta")); return [row.title, row.querySelector("[data-flock-sheep]"), row.querySelector("[data-coding-session-time]") !== null]; })()`,
			),
			["", null, true],
		);
		for (const scheme of ["light", "dark"] as const) {
			await browser.colorScheme(scheme);
			await shot(`desktop-${scheme}`);
		}
		// Pressing the sheep opens its session, as pressing the name does; what was read has no mark.
		const at = await browser.evaluate<{ x: number; y: number }>(
			`(() => { const { left, top } = ${named("Textos de la portada")}.querySelector("[data-flock-sheep]").getBoundingClientRect(); return { x: left + 18, y: top + 18 }; })()`,
		);
		for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
			await browser.call("Input.dispatchMouseEvent", { type, ...at, button: "left", buttons: 1, clickCount: 1 });
		await browser.wait(`${named("Textos de la portada")}.querySelector("[aria-current]") !== null`);
		await browser.wait(`${named("Textos de la portada")}.querySelector("[data-session-mark]") === null`);
		await browser.wait(`${named("Textos de la portada")}.querySelector("[data-coding-session-time]") !== null`);
		await shot("desktop-read");
		// Live: its issue left at a question, it waits.
		await page.lead((book, ctx) => book.assign({ ref: `${APP}#9`, session: texts.session }, ctx));
		await browser.wait(`${named("Textos de la portada")}.dataset.captainSheep === "campana"`);
		await page.lead((book, ctx) => book.assign({ ref: `${APP}#9`, session: null }, ctx));
		await browser.wait(RIGHT);

		await browser.size(PHONE);
		await sharp(browser, PHONE);
		await browser.call("Emulation.setUserAgentOverride", {
			userAgent: await browser.evaluate<string>("navigator.userAgent"),
			acceptLanguage: "es-AR",
		});
		await browser.reload();
		await browser.click("[data-coding-rail-open]");
		await unfold(browser);
		await browser.wait(RIGHT);
		// The drawer slides in: then the edge of what waits is on the screen.
		await browser.wait(`${named("Pago con tarjeta")}.getBoundingClientRect().left >= 0`);
		await new Promise((done) => setTimeout(done, 1_000));
		const words = (await seen()).map(({ says }) => says);
		assert.ok(words.includes("Te espera") && words.includes("Trabajando · Verificador"), words.join());
		assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"), "it fits a phone");
		for (const scheme of ["light", "dark"] as const) {
			await browser.colorScheme(scheme);
			await shot(`phone-${scheme}`);
		}
		// Its menu's head has the sheep for an icon, whatever its size there.
		await browser.evaluate(
			`${named("Carrito nuevo")}.querySelector("[data-coding-more]").setAttribute("data-probe", "")`,
		);
		await browser.click("[data-probe]");
		await browser.wait(`document.querySelector("[role=dialog] [data-flock-sheep][data-sheep=casco]") !== null`);
		await new Promise((done) => setTimeout(done, 1_000));
		await shot("phone-menu");
		assert.deepEqual(
			browser.errors.filter((each) => !each.includes('reads "tracker"')),
			[],
		);
		assert.deepEqual(github.writes(), []);
	} finally {
		await page.close(context);
		github.close();
	}
});
