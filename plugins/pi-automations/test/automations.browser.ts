// The section and its tabs, the form, the bar's entry, a captain's panel, the Inbox and the Settings in a real browser, in
// the dark theme, with runs that really ran. Run: npm run test:browser, with CHROMIUM_BIN; the pictures go to
// PI_ROAM_SHOTS. WORKSPACES_DIR adds that plugin.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, LocaleChoice, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { BROWSER_SKIP, DESKTOP, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import type { Card } from "../contract.ts";
import { stamp } from "../schedule.ts";
import { Store } from "../store.ts";
import { MINUTE, pageWorld, zone } from "./world.ts";

const ended = (card: Card) => card.runs.length > 0 && !["waiting", "starting", "running"].includes(card.runs[0]!.state);
const fits = "document.documentElement.scrollWidth <= innerWidth";
const DIALOG = "[role=alertdialog], [role=dialog]";
const ANSWER =
	"**Three** PRs are open, *none* blocked:\n\n- `#57` waits for you\n- [#60](https://example.com) is green\n\n<img src=x onerror=\"document.title='taken'\">";
const MORNING = "Resumen de la mañana";
const CI = "Mirar el CI";

async function start(language: string) {
	await mkdir(SHOTS, { recursive: true });
	const { page, w } = await pageWorld(DESKTOP, [ANSWER]);
	const { browser } = page;
	await browser.colorScheme("dark");
	await browser.call("Emulation.setTimezoneOverride", { timezoneId: zone });
	await w.as(w.owner, async (ctx) => (await ctx.get(LocaleChoice, {})).choose(language, ctx));
	const has = (selector: string) => browser.wait(`document.querySelector(${JSON.stringify(selector)}) !== null`);
	const TABS = "[data-automations-board] [data-pane-tab]";
	return {
		page,
		w,
		browser,
		has,
		gone: (selector: string) => browser.wait(`document.querySelector(${JSON.stringify(selector)}) === null`),
		shot: (name: string) => browser.screenshot(join(SHOTS, `${language}-${name}.png`)),
		rows: (count: number) => browser.wait(`document.querySelectorAll("[data-automations-row]").length === ${count}`),
		row: (name: string) => browser.click(`[data-automations-row="${name}"]`),
		/** The automation shown, by its title. */
		shows: (name: string) =>
			browser.wait(`document.querySelector("[data-automation] h3")?.innerText === ${JSON.stringify(name)}`),
		tabs: (count: number) => browser.wait(`document.querySelectorAll("${TABS}").length === ${count}`),
		tab: (at: number) => browser.click(`${TABS}:nth-child(${at + 1} of [data-pane-tab])`),
		/** By the middle button, as in any browser. */
		closeTab: (at: number) =>
			browser.evaluate(
				`document.querySelectorAll("${TABS} [role=tab]")[${at}].dispatchEvent(new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }))`,
			),
		key: async (name: string, code: number) => {
			for (const type of ["keyDown", "keyUp"])
				await browser.call("Input.dispatchKeyEvent", { type, key: name, code: name, windowsVirtualKeyCode: code });
		},
		/** Presses the button of the open question that says `words`. */
		agree: async (words: RegExp) => {
			// A phone's drawer is a dialog too, there while hidden.
			const button = `[...document.querySelectorAll("[role=alertdialog] button, [role=dialog] button")].findLast((each) => each.checkVisibility({ visibilityProperty: true }) && each.closest("[inert], [aria-hidden=true]") === null && ${words}.test(each.innerText.trim()))`;
			await browser.wait(`${button} !== undefined`);
			await browser.evaluate(`${button}.click()`);
		},
		/** Writes `text` in place of what a field holds. */
		fill: (selector: string, text: string) =>
			browser.evaluate(`(() => {
				const field = document.querySelector(${JSON.stringify(selector)});
				Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, ${JSON.stringify(text)});
				field.dispatchEvent(new Event("input", { bubbles: true }));
			})()`),
	};
}

for (const language of ["es", "en"] as const) {
	it(`lists automations and opens each in a tab (${language})`, { skip: BROWSER_SKIP }, async () => {
		const p = await start(language);
		const { page, w, browser, has, gone, shot, rows, row, shows, tabs, tab, closeTab, agree, fill } = p;
		try {
			const { place, session } = await w.captain("Mobile");
			await w.captain("Infra");
			const to = { kind: "message", to: place, toName: "Mobile" } as const;
			const morning = await w.automation(
				{
					when: { kind: "weekly", days: [1, 2, 3, 4, 5], time: "09:00", zone },
					act: { ...to, text: "What is left from yesterday, and what is stuck?" },
					tell: true,
				},
				w.pi,
				MORNING,
			);
			await w.automation(
				{
					when: { kind: "cron", expression: "0 7 1 * *", zone },
					act: { kind: "session", name: "Deps", brief: "Update them." },
				},
				w.pi,
				"Revisar dependencias",
			);
			const ci = await w.automation({ act: { ...to, text: "Look at the CI." } }, place, CI);
			await w.past(ci, 90 * MINUTE, { owner: { kind: "captain", session, name: "Mobile" } });
			await w.poke();
			await w.card(ci, ended, "the CI's run", place);
			await w.edit(morning, (edit, ctx) => edit.tryNow({}, ctx));
			await w.card(morning, ended, "the morning's run");

			// One entry in the bar, listing none.
			await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
			await has("[data-automations-open]");
			assert.equal(
				await browser.evaluate(`document.querySelectorAll("[data-automations-rail] :is(a, li)").length`),
				1,
			);
			assert.equal(
				await browser.evaluate(
					`[...document.querySelectorAll("[data-coding-places] [data-automation-icon]")].filter((icon) => icon.checkVisibility()).length`,
				),
				0,
			);
			await browser.click("[data-automations-open]");
			await rows(3);
			await browser.settled("[data-automations-board]");
			await shot("1-lista");

			// Paused and resumed from its row, without opening it.
			const act = `li:has(> [data-automations-row="${CI}"]) [data-automations-row-act=pause]`;
			const near = async () => {
				const { x, y } = await browser.box(`[data-automations-row="${CI}"]`);
				await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + 40, y: y + 10 });
				await browser.wait(`document.querySelector(${JSON.stringify(act)}).checkVisibility()`);
			};
			await near();
			await shot("1b-fila");
			for (const label of [/^(Resume|Reanudar)/, /^(Pause|Pausar)/]) {
				// By when each runs next, a paused one goes last.
				await near();
				await browser.click(act);
				await browser.wait(`${label}.test(document.querySelector(${JSON.stringify(act)}).ariaLabel)`);
			}

			// Each opens as a tab of the same page; the list stays first. Its answer is drawn, not its marks, nor its HTML.
			await row(MORNING);
			await browser.wait(`document.querySelector("[data-automation-prose] strong") !== null`);
			assert.equal(await browser.evaluate(`document.querySelector("[data-automation-prose] img")`), null);
			assert.notEqual(await browser.evaluate(`document.title`), "taken");
			await tab(0);
			await row(CI);
			await shows(CI);
			await tabs(3);
			await browser.settled("[data-automations-board]");
			await shot("2-dos-pestanas");

			// Back shows the one before; a reload keeps the tab and those beside it.
			await tab(1);
			await shows(MORNING);
			await browser.back();
			await shows(CI);
			await browser.reload();
			await tabs(3);
			await shows(CI);
			// The keyboard goes from tab to tab.
			await browser.evaluate(`document.querySelector('[role=tab][aria-selected="true"]').focus()`);
			await p.key("ArrowLeft", 37);
			await browser.enter();
			await shows(MORNING);

			// A new one is a tab too: too often is said before it is saved.
			await browser.click("[data-automations-tab-new]");
			await has("[data-automation-form]");
			await tabs(4);
			await browser.type("[data-automation-name]", "Build nocturno");
			await browser.click('[data-automation-kind="cron"]');
			await has("[data-automation-cron]");
			await fill("[data-automation-cron]", "*/2 * * * *");
			await browser.wait(`/5 min/.test(document.querySelector("[data-automation-preview]").innerText)`);
			assert.equal(await browser.evaluate(`document.querySelector("[data-automation-save]").disabled`), true);
			await fill("[data-automation-cron]", "30 6 * * 1-5");
			// Its zone, found among hundreds by typing.
			await browser.click("[data-automation-zone]");
			await browser.type("[data-automation-zone-search]", "madrid");
			await browser.wait(`document.querySelectorAll("[data-automation-zone-option]").length === 1`);
			await new Promise((resolve) => setTimeout(resolve, 400));
			await shot("4b-zona");
			await browser.enter();
			await browser.wait(`document.querySelector("[data-automation-zone]").innerText.includes("Europe/Madrid")`);
			await browser.type("[data-automation-text]", "Is last night's build green?");
			// What was typed outlives another tab and a reload.
			await tab(1);
			await shows(MORNING);
			await browser.reload();
			await tabs(4);
			await tab(3);
			await browser.wait(`document.querySelector("[data-automation-name]")?.value === "Build nocturno"`);
			// Closing it asks; no is no.
			await closeTab(3);
			await has("[data-automations-unsaved]");
			await browser.settled("[data-automations-unsaved]");
			await shot("3-cerrar-sin-guardar");
			await browser.escape();
			await gone("[data-automations-unsaved]");
			await tabs(4);
			await browser.click("[data-automation-to] button, button[data-automation-to]");
			const option = `[...document.querySelectorAll("[role^=menuitem], [role=option]")].find((item) => item.innerText.includes("Mobile"))`;
			await browser.wait(`${option} !== undefined`);
			await browser.evaluate(`${option}.click()`);
			await browser.wait(`!document.querySelector("[data-automation-save]").disabled`);
			await browser.settled("[data-automation-form]");
			await shot("4-crear");
			// Enter in a field saves, and the tab becomes that automation's.
			await browser.evaluate(`document.querySelector("[data-automation-name]").focus()`);
			await browser.enter();
			await shows("Build nocturno");
			await tabs(4);

			// Changed, its name too; tried; removed, its tab with it.
			await browser.click("[data-automation-edit]");
			await has("[data-automation-form]");
			await fill("[data-automation-name]", "Build de anoche");
			await browser.click("[data-automation-save]");
			await shows("Build de anoche");
			await browser.click("[data-automation-try]");
			await has('[data-automation-run="done"]');
			await browser.click("[data-automation-remove]");
			await agree(/^(Remove|Eliminar)$/);
			await tabs(3);
			await shows(CI);
			// Closed anyway, what was changed is lost; with nothing unsaved there is no question.
			await tab(2);
			await browser.click("[data-automation-edit]");
			await has("[data-automation-form]");
			await fill("[data-automation-name]", "Otro nombre");
			await closeTab(2);
			await agree(/^(Close|Cerrar)$/);
			await tabs(2);
			await shows(MORNING);
			await tab(0);
			await row(CI);
			await shows(CI);
			await tabs(3);
			await closeTab(2);
			await tabs(2);

			// In the captain's panel, its own, which open here; its message in the chat is the automation's.
			await browser.click(`[data-captain="${place}"] [data-coding-row]`);
			await has("[data-automation-message]");
			await browser.settled("[data-captain-logbook]");
			await browser.click("[data-captain-tab=setup]");
			await browser.wait(`document.querySelectorAll("[data-automations-captain] li").length === 2`);
			await browser.settled("[data-captain-logbook]");
			await shot("8-captain");
			await browser.click("[data-automations-captain] li a");
			await shows(CI);
			await tabs(2);
			// From there the switches for all of Pi still work: they are asked of Root.
			await tab(0);
			await has("[data-automations-pause]");
			await browser.click("[data-automations-pause]");
			await has("[data-automations-off]");
			await browser.click("[data-automations-pause]");
			await gone("[data-automations-off]");
			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close(context);
		}
	});

	it(`folds the finished, says what failed, and fits a phone (${language})`, { skip: BROWSER_SKIP }, async () => {
		const p = await start(language);
		const { page, w, browser, has, gone, shot, rows, row, shows, tab, agree } = p;
		try {
			const { place } = await w.captain("Mobile");
			const to = { kind: "message", to: place, toName: "Mobile", text: "Hi" } as const;
			const morning = await w.automation({ act: to, tell: true }, w.pi, MORNING);
			await w.edit(morning, (edit, ctx) => edit.tryNow({}, ctx));
			await w.card(morning, ended, "the morning's run");
			const only = await w.automation({ act: to }, w.pi, "Una sola vez");
			await w.past(only, 90 * MINUTE, {
				plan: { when: { kind: "once", at: stamp(Date.now() - 60 * MINUTE, zone).slice(0, 16), zone } },
			});
			await w.poke();
			await w.card(only, ended, "its one run");

			// One that ran its only time is folded away, and the lot can be removed.
			await page.open(await w.boardPath());
			await has("[data-automations-finished=folded]");
			await rows(1);
			await browser.click("[data-automations-finished-fold]");
			await rows(2);
			await browser.settled("[data-automations-board]");
			await shot("5-terminadas");
			await browser.click("[data-automations-finished-remove]");
			await agree(/^(Remove|Eliminar)$/);
			await gone("[data-automations-finished]");
			await rows(1);

			// A failure shows on the bar's entry, as a sign, until it is looked at.
			await gone("[data-automations-sign]");
			const broken = await w.automation(
				{ act: { ...to, to: await w.session("No model", w.pi, null) } },
				w.pi,
				"Sin modelo",
			);
			await w.edit(broken, (edit, ctx) => edit.tryNow({}, ctx));
			await w.card(broken, ended, "its failure");
			await has('[data-automations-sign="failed"]');
			await browser.settled("[data-automations-board]");
			await shot("6-aviso-en-la-barra");
			await row("Sin modelo");
			await has('[data-automation-run="failed"]');
			await gone("[data-automations-sign]");

			// Many: the page keeps its width, and the one shown is in view.
			await tab(0);
			const names = [1, 2, 3, 4, 5, 6, 7].map((count) => `Una con un nombre bastante largo ${count}`);
			for (const name of names) await w.automation({ act: to }, w.pi, name);
			await rows(9);
			for (const name of names) {
				await row(name);
				await shows(name);
				await browser.evaluate(`document.querySelector("[data-automations-board] [role=tab]").click()`);
				await rows(9);
			}
			await row(names.at(-1)!);
			await shows(names.at(-1)!);
			await browser.settled("[data-automations-board]");
			assert.ok(await browser.evaluate(fits), "many tabs don't widen the page");
			assert.ok(
				await browser.evaluate(
					`(() => { const { left, right } = document.querySelector('[role=tab][aria-selected="true"]').getBoundingClientRect(); return left >= 0 && right <= innerWidth; })()`,
				),
				"the one shown is in view",
			);
			await shot("7-muchas");

			// Told in the Inbox.
			await page.open(`/at/w/${w.pi}/-/~inbox?app=${CodingApp}`);
			await browser.wait(`document.body.innerText.includes("${MORNING}:")`);
			await browser.evaluate(
				`[...document.querySelectorAll("a, button")].find((each) => each.innerText.includes("${MORNING}:")).click()`,
			);
			await has("[data-automation-seen]");
			await browser.settled("[data-automation-told]");
			await shot("9-bandeja");
			await browser.click("[data-automation-seen]");
			await gone("[data-automation-seen]");
			// The Inbox is still leaving its request: a navigation of its own would cut this one off.
			await new Promise((resolve) => setTimeout(resolve, 1_000));
			await page.open(`${(await w.boardPath()).split("?")[0]}/settings`);
			await has("[data-automations-settings]");
			await browser.settled("[data-automations-settings]");
			await shot("10-ajustes");

			// As a restored Pi: held until the person confirms, told what the other one does.
			await w.asServer(async (ctx) => (await ctx.get(Store, {})).here({ identity: "other", confirmed: false }, ctx));
			await page.open(await w.boardPath());
			await has("[data-automations-held]");
			await browser.click("[data-automations-held] button");
			await has(DIALOG);
			await browser.settled(DIALOG);
			await shot("11-restaurado");
			await agree(/^(Run them here|Que corran acá)$/);
			await gone("[data-automations-held]");

			// On a phone the list, then one over the whole screen, and back.
			await browser.size(PHONE);
			await page.open(await w.boardPath());
			await rows(9);
			await browser.settled("[data-automations-board]");
			assert.ok(await browser.evaluate(fits), "the list fits a phone");
			assert.equal(
				await browser.evaluate(`document.querySelector("[data-automations-board] [data-pane-tab]")`),
				null,
			);
			await shot("12-celular-lista");
			await row(MORNING);
			await has("[data-automation-prose] strong");
			await browser.settled("[data-automation]");
			assert.ok(await browser.evaluate(fits), "an automation fits a phone");
			await shot("13-celular-una");
			await browser.click("[data-automations-back]");
			await rows(9);
			await browser.click("[data-automations-add]");
			await has("[data-automation-form]");
			await browser.type("[data-automation-name]", "Build nocturno");
			await browser.settled("[data-automation-form]");
			assert.ok(await browser.evaluate(fits), "the form fits a phone");
			await shot("14-celular-crear");
			await browser.click("[data-automations-back]");
			await has("[data-automations-unsaved]");
			await browser.settled("[data-automations-unsaved]");
			await agree(/^(Close|Cerrar)$/);
			await rows(9);
			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close(context);
		}
	});
}

const { WORKSPACES_DIR } = process.env;
const NO_SPACES = WORKSPACES_DIR === undefined ? "no WORKSPACES_DIR" : false;
it("shows each workspace its own, and follows a moved captain", { skip: BROWSER_SKIP || NO_SPACES }, async () => {
	const { page, w, browser, has } = await start("es");
	/** Opens the section from the bar of the workspace shown. */
	const lists = async (...names: string[]) => {
		await has("[data-automations-open]");
		await browser.click("[data-automations-open]");
		await browser.wait(
			`[...document.querySelectorAll("[data-automations-row]")].map((row) => row.dataset.automationsRow).join(",") === ${JSON.stringify(names.join(","))}`,
		);
	};
	try {
		const { Spaces } = await import(new URL("contract.ts", `file://${WORKSPACES_DIR}/`).href);
		const space = (name: string) =>
			w.as(w.owner, async (ctx) => {
				const spaces = (await ctx.get(Spaces as never, {} as never)) as never as {
					create: (args: object, ctx: object) => Promise<{ space: typeof w.pi }>;
				};
				return (await spaces.create({ name, icon: "home", color: "blue" }, ctx)).space;
			});
		const home = await space("Casa");
		const work = await space("Trabajo");
		const { place } = await w.captain("Mobile", home);
		const act = { kind: "message", to: place, toName: "Mobile", text: "Hi" } as const;
		const daily = { kind: "weekly" as const, days: [1, 2, 3, 4, 5, 6, 7], zone };
		const auto = await w.automation({ act, when: { ...daily, time: "09:00" } }, place, "CI");
		const session = await w.session("Notes", work);
		await w.automation(
			{ act: { ...act, to: session, toName: "Notes" }, when: { ...daily, time: "10:00" } },
			work,
			"Notas",
		);
		await page.open(`/at/w/${home}`);
		await lists("CI");
		// Its switches are Root's, and the reader has them there.
		await has("[data-automations-pause]");
		await browser.settled("[data-automations-board]");
		await browser.screenshot(join(SHOTS, "workspace-casa.png"));
		await page.open(`/at/w/${work}`);
		await lists("Notas");
		await w.as(w.owner, async (ctx) => {
			const from = withTicks(await ctx.get(Workspace, { workspace: home }), "move")!;
			await from.moveWorkspace({ workspace: place, to: work } as never, ctx);
		});
		await browser.wait(`document.querySelectorAll("[data-automations-row]").length === 2`);
		await browser.screenshot(join(SHOTS, "workspace-trabajo.png"));
		// It still runs, with its captain.
		await w.past(auto, 24 * 60 * MINUTE);
		await w.poke();
		assert.equal((await w.card(auto, ended, "the run", place)).runs[0]!.state, "done");
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});
