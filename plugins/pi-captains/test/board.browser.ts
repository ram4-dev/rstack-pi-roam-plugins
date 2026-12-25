// The board in a real browser: its switch in the setup, and an issue that goes to the ended ones by itself, with the
// message in the chat. SHEEP_LOOK names the folder of a look to wear (RAM4's), as in sheep.browser.ts.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { BoardClock } from "../board-contract.ts";
import { fakeGithub, fakeIssue } from "./fake-github.ts";
import { BESIDE } from "./flock.ts";
import { captainPage } from "./issue-page.ts";

const APP = "octocat/tienda";
const SWITCH = "[data-captain-board]";

it(
	"closes an issue while it is looked at, says so in the chat, and is turned off",
	{ skip: BROWSER_SKIP },
	async () => {
		const github = fakeGithub({
			[APP]: {
				issues: [
					fakeIssue(APP, 12, { title: "Carrito nuevo", labels: ["agent:review"] }),
					fakeIssue(APP, 9, { title: "Cupones", body: "- [x] Alta\n- [ ] Baja" }),
				],
			},
		});
		const page = await captainPage(DESKTOP, ["Listo."], { repos: [APP] }, BESIDE);
		const { browser, server } = page;
		const look = () =>
			server.host.root(async (ctx) => (await ctx.get(BoardClock, {})).look({ settled: true }, ctx), context);
		const shot = (name: string) =>
			browser.screenshot(join(SHOTS, `board-${BESIDE.length === 0 ? "pi" : "ram4"}-${name}.png`));
		const spanish = async () =>
			browser.call("Emulation.setUserAgentOverride", {
				userAgent: await browser.evaluate<string>("navigator.userAgent"),
				acceptLanguage: "es-AR",
			});
		try {
			await look();
			for (const [name, issue] of [
				["Carrito nuevo", 12],
				["Cupones", 9],
			] as const)
				await page.lead((book, ctx) =>
					book.start({ name, brief: "Work.", call: name, issue: `${APP}#${issue}`, role: "worker" }, ctx),
				);
			await page.bookWhen(({ reports }) => reports.length === 2);
			await spanish();
			await page.show();
			const row = (issue: number) => `[data-captain-issue-row="${APP}#${issue}"]`;
			const group = (issue: number) =>
				`document.querySelector('${row(issue)}')?.closest("[data-captain-group]").dataset.captainGroup`;
			await browser.wait(`${group(12)} !== undefined && ${group(12)} !== "closed"`);
			const now = new Date().toISOString();
			github.change((state) => {
				state.repos[APP]!.pulls = [
					{ number: 40, state: "MERGED", mergedAt: now, closes: [12] },
					{ number: 41, state: "MERGED", mergedAt: now, closes: [9] },
				];
			});
			await look();
			// Live, with nothing pressed: it is among the ended ones, which are folded.
			await browser.wait(`document.querySelector('${row(12)}') === null && ${group(9)} !== undefined`);
			await browser.wait(`document.body.innerText.includes("tienda#12 was closed")`);
			assert.ok(await browser.evaluate(`document.body.innerText.includes("1 box of its description is unchecked")`));
			for (const scheme of ["light", "dark"] as const) {
				await browser.colorScheme(scheme);
				await shot(`chat-${scheme}`);
			}

			await browser.click("[data-captain-tab=setup]");
			await browser.wait(`document.querySelector('[data-captain-board="on"]') !== null`);
			assert.match(await browser.text("[data-captain-logbook]"), /Cerrar issues al mergear.*cada 3 minutos/);
			await browser.evaluate(`document.querySelector("${SWITCH}").scrollIntoView({ block: "nearest" })`);
			await shot("setup-dark");
			await browser.click(SWITCH);
			await browser.wait(`document.querySelector('[data-captain-board="off"]') !== null`);
			const before = github.looks();
			await look();
			assert.equal(github.looks(), before, "off, nothing is read");

			await browser.size(PHONE);
			await browser.reload();
			await browser.click("[data-captain-panel=plan]");
			await browser.click("[data-captain-tab=setup]");
			await browser.wait(`document.querySelector('[data-captain-board="off"]') !== null`);
			assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"), "it fits a phone");
			await browser.evaluate(`document.querySelector("${SWITCH}").scrollIntoView({ block: "center" })`);
			await browser.colorScheme("light");
			await shot("setup-phone");
			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close(context);
			github.close();
		}
	},
);
