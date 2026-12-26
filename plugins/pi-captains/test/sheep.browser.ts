// The flock's tab in a real browser: sessions in each state, each as its sheep and in words, on a desktop and a phone.
// SHEEP_LOOK names the folders of a look to wear (RAM4's) and of plugins beside, by ":". Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { APP, BESIDE, FLOCK, flockGithub, startFlock } from "./flock.ts";
import { captainPage } from "./issue-page.ts";

const LIST = `[...document.querySelectorAll("[data-captain-logbook] [data-captain-sheep]")]`;

it("shows each session of the flock as its sheep, and says it", { skip: BROWSER_SKIP }, async () => {
	const github = flockGithub();
	const page = await captainPage(DESKTOP, ["ok"], { repos: [APP] }, BESIDE);
	const { browser } = page;
	const shot = async (name: string) => {
		await browser.settled("[data-captain-logbook]");
		await browser.screenshot(join(SHOTS, `sheep-${BESIDE.length === 0 ? "pi" : "ram4"}-${name}.png`));
	};
	try {
		await startFlock(page);
		await page.show();
		await browser.wait(`document.querySelector("[data-captain-tab=crew]") !== null`);
		await browser.click("[data-captain-tab=crew]");
		const seen = () =>
			browser.evaluate<[string, string, string][]>(
				`${LIST}.map((row) => {
					const link = row.querySelector("a");
					return [link.innerText, row.dataset.captainSheep, document.getElementById(link.getAttribute("aria-describedby")).innerText];
				}).sort()`,
			);
		const right = `${LIST}.length === ${FLOCK.length} && ${JSON.stringify(FLOCK.map(({ name, sheep }) => [name, sheep]))}.every(([name, sheep]) => ${LIST}.some((row) => row.querySelector("a").innerText === name && row.dataset.captainSheep === sheep))`;
		await browser.wait(right).catch(async (error) => {
			throw new Error(JSON.stringify(await seen()), { cause: error });
		});
		for (const [name, , says] of await seen()) assert.match(says, FLOCK.find((each) => each.name === name)!.says);
		// Those at work say since when nothing new came of them, and no others.
		await browser.wait(
			`${LIST}.every((row) => (row.querySelector("[data-captain-last-entry]") !== null) === ["casco", "lentes", "soporte", "minera", "clasica"].includes(row.dataset.captainSheep))`,
		);
		// One mark for one thing: Pi's shows only for an answer not read yet.
		assert.equal(
			await browser.evaluate(
				`document.querySelectorAll("[data-captain-logbook] [data-session-mark]:not([data-session-mark=unread])").length`,
			),
			0,
		);
		// Each drawing is there, at its size, and the row little taller than its words.
		const drawn = await browser.evaluate<{ url: string; wide: number; tall: number }[]>(
			`${LIST}.map((row) => { const s = row.querySelector("[data-sheep]"); return { url: getComputedStyle(s).backgroundImage, wide: s.offsetWidth, tall: row.offsetHeight }; })`,
		);
		assert.equal(new Set(drawn.map(({ url }) => url)).size, FLOCK.length);
		for (const { wide, tall } of drawn) assert.ok(wide === 42 && tall >= 58 && tall <= 130, `${wide} in ${tall}`);
		// The red is only on what waits for whoever looks.
		const edges = await browser.evaluate<[string, string][]>(
			`${LIST}.map((row) => [row.dataset.captainSheep, getComputedStyle(row).borderInlineStartColor])`,
		);
		for (const [sheep, color] of edges) assert.equal(color === "rgba(0, 0, 0, 0)", sheep !== "campana", sheep);

		for (const scheme of ["dark", "light"] as const) {
			await browser.colorScheme(scheme);
			await shot(`desktop-${scheme}`);
		}
		await browser.size(PHONE);
		// And in Spanish.
		await browser.call("Emulation.setUserAgentOverride", {
			userAgent: await browser.evaluate<string>("navigator.userAgent"),
			acceptLanguage: "es-AR",
		});
		await browser.reload();
		await browser.wait(`document.querySelector("[data-captain-panel=plan]") !== null`);
		await browser.click("[data-captain-panel=plan]");
		await browser.wait(`document.querySelector("[data-captain-tab=crew]")?.checkVisibility() === true`);
		await browser.click("[data-captain-tab=crew]");
		await browser.wait(right);
		assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"), "it fits a phone");
		const words = (await seen()).map(([, , says]) => says);
		assert.ok(words.includes("Te espera") && words.includes("Trabajando · Verificador"), words.join());
		for (const scheme of ["light", "dark"] as const) {
			await browser.colorScheme(scheme);
			await shot(`phone-${scheme}`);
		}

		// Its issue left at a question: it waits too. Live, with nothing opened again.
		const free = (await page.lead((book, ctx) => book.listCrew({}, ctx))).find(({ name }) => /portada/.test(name))!;
		await page.lead((book, ctx) => book.assign({ ref: `${APP}#9`, session: free.session }, ctx));
		await browser.wait(`${LIST}.find((row) => row.innerText.includes("portada")).dataset.captainSheep === "campana"`);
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
