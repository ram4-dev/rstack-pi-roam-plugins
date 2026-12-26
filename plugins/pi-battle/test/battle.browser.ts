// Two people, two browsers, one Pi: npm run test:browser, with CHROMIUM_BIN; pictures go to PI_ROAM_SHOTS. PokéAPI is a
// stand-in of made-up creatures (api.ts).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	LocaleChoice,
	SIGN_IN_STORAGE,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import {
	BROWSER_SKIP,
	Browser,
	DESKTOP,
	openPage,
	owner,
	type PagePerson,
	PHONE,
	person,
	SHOTS,
	type TestServer,
} from "@earendil-works/pi-roam/v1/testing";
import { Here } from "../contract.ts";
import { api } from "./api.ts";
import { asServer, BATTLE, LIMITS, LOOK, piOf, session, used } from "./world.ts";

const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
const fits = "document.documentElement.scrollWidth <= innerWidth";
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** `browser`, as somebody plays with it. */
function hands(browser: Browser) {
	const has = (selector: string) => browser.wait(`${q(selector)} !== null`);
	const press = async (selector: string) => {
		await browser.wait(
			`${q(selector)} !== null && !${q(selector)}.disabled && ${q(selector)}.ariaDisabled !== 'true'`,
		);
		await browser.evaluate(`${q(selector)}.click()`);
	};
	return {
		...{ browser, has, press },
		gone: (selector: string) => browser.wait(`${q(selector)} === null`),
		text: (selector: string) => browser.evaluate<string>(`${q(selector)}?.innerText ?? ""`),
		shot: (name: string) => browser.screenshot(join(SHOTS, `${name}.png`)),
		open: async () => {
			await has("[data-battle-open]");
			// Pi may still be choosing what a page just opened shows, over what was pressed meanwhile.
			for (let tries = 0; tries < 10; tries++) {
				await browser.evaluate(`${q("[data-battle-open]")}?.click()`);
				for (let times = 0; times < 20; times++) {
					await pause(100);
					if (await browser.evaluate(`${q("[data-battle-page]")} !== null`)) return;
				}
			}
			await has("[data-battle-page]");
		},
	};
}
type Hands = ReturnType<typeof hands>;

/** The second person's browser, signed in as openPage signs in the first's. */
async function another(t: TestServer, who: PagePerson): Promise<Browser> {
	const { person, name } = who;
	const { token } = await asServer(t, async (ctx) =>
		(await ctx.get(SignIns, {})).issue(
			{ person, name, provider: "test", subject: person, label: "browser test", kind: "browser" },
			ctx,
		),
	);
	const browser = await Browser.start();
	await browser.size(PHONE);
	await browser.open(`http://127.0.0.1:${t.port}/_pi-roam/signed-in`);
	await browser.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(token)})`);
	return browser;
}
const speak = async (t: TestServer, who: PagePerson, language: string) =>
	(await t.client(who, context)).root(async (ctx) => (await ctx.get(LocaleChoice, {})).choose(language, ctx), context);
const path = (pi: WorkspaceId) => `/at/w/${pi}?app=${CodingApp}`;

/** Both attack until it ends. */
async function toTheEnd(one: Hands, two: Hands): Promise<number> {
	const act = async ({ browser }: Hands) => {
		let turns = 0;
		for (;;) {
			await browser.wait(
				`${q("[data-battle-move]:not([aria-disabled=true])")} !== null || ${q("[data-battle-end]")} !== null`,
			);
			if (await browser.evaluate(`${q("[data-battle-end]")} !== null`)) return turns;
			await browser.evaluate(`${q("[data-battle-move]:not([aria-disabled=true])")}?.click()`);
			turns++;
		}
	};
	return Math.max(...(await Promise.all([act(one), act(two)])));
}

it(
	"two people find each other, play, reload, go again, and one leaves",
	{ skip: BROWSER_SKIP, timeout: 400_000 },
	async () => {
		await mkdir(SHOTS, { recursive: true });
		const fake = api();
		const page = await openPage(
			{ plugins: [BATTLE, LIMITS, LOOK], as: owner, viewport: DESKTOP, colorScheme: "dark" },
			context,
		);
		const { server: t, as: ana } = page;
		let second: Browser | undefined;
		const [one] = [hands(page.browser)];
		try {
			const pi = await piOf(t);
			const beto = await person(t, { name: "Beto", in: [pi], role: "viewer" }, context);
			await used(t, await session(t, pi, { kind: "person", person: ana.person }, "De Ana"), 300_000_000);
			await speak(t, ana, "es");
			await speak(t, beto, "en");
			const here = () => t.host.references(Here).value.length;
			await page.open(path(pi));
			await one.has("[data-battle-open]");
			// With the game closed: nobody is there, and nobody is asked for anything.
			await pause(500);
			assert.deepEqual([here(), fake.asked.length], [0, 0]);
			await one.open();
			await one.has("[data-battle-team]");
			// Without anything added to the browser: the pictures come by the page's own link.
			await one.browser.wait(
				`[...document.querySelectorAll("img[data-battle-art]")].filter((each) => each.naturalWidth === 48).length === 2`,
			);

			// What an ability is, and an attack: at a press, one at a time, and in the reader's language if there is.
			const card = "[data-battle-card]";
			await one.press(`${card} [data-battle-about=ability]`);
			await one.browser.wait(`/(don|gift) \\d+/.test(${q(`${card} [data-battle-about-open=ability]`)}?.innerText)`);
			assert.match(await one.text(`${card} [data-battle-about-open]`), /todavía no actúa/);
			await one.browser.evaluate(`${q(`${card} [data-battle-about-open]`)}.scrollIntoView({ block: "end" })`);
			await one.shot("habilidad-equipo");
			await one.press(`${card} [data-battle-about='1']`);
			await one.browser.wait(`/Pega el golpe/.test(${q(`${card} [data-battle-about-open='1']`)}?.innerText)`);
			await one.gone(`${card} [data-battle-about-open=ability]`);
			assert.match(
				await one.text(`${card} [data-battle-about-open='1']`),
				/Tipo (Clase|Kind) \d+ · Potencia \d+ · Precisión \d+%/,
			);
			await one.press(`${card} [data-battle-about='1']`);
			await one.gone(`${card} [data-battle-about-open]`);

			second = await another(t, beto);
			const two = hands(second);
			await second.open(`http://127.0.0.1:${t.port}${path(pi)}`);
			await two.open();
			await two.has("[data-battle-team]");
			assert.ok(await second.evaluate(fits), "the team fits on a phone");

			// Ana looks; Beto sees her with her level, never her tokens, and asks.
			await one.press("[data-battle-seek]");
			await one.has("[data-battle-seeking]");
			await two.has("[data-battle-seeker]");
			assert.match(await two.text("[data-battle-seeker]"), /Lv 32/);
			assert.doesNotMatch(await second.evaluate<string>("document.body.innerText"), /300\s?M/);
			await two.press("[data-battle-seeker] button");
			await one.has("[data-battle-asked=Beto]");
			await one.shot("desafio");
			// Wherever the page is at, and on a phone too: it is in sight.
			await one.browser.size(PHONE);
			await one.browser.evaluate(`${q("[data-battle-page]")}.scrollTo(0, 1e6)`);
			await one.browser.wait(`(() => {
				const accept = ${q("[data-battle-accept]")};
				const { top, bottom, left, right } = accept.getBoundingClientRect();
				const over = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
				return ${q("[data-battle-page]")}.scrollTop > 300 && top >= 0 && bottom <= innerHeight && accept.contains(over);
			})()`);
			await one.shot("desafio-celular");
			await one.browser.size(DESKTOP);
			await one.press("[data-battle-accept]");
			await one.has("[data-battle-fight=on]");
			await two.has("[data-battle-fight=on]");
			assert.ok(await second.evaluate(fits), "a battle fits on a phone");
			assert.match(await one.text("[data-battle-box=rival]"), /Beto/);

			// Reading what an attack does isn't choosing it, with a finger or with the keyboard; the clock is in sight.
			for (const [hand, about] of [
				[two, "0"],
				[two, "3"],
				[two, "ability"],
			] as const) {
				await hand.browser.wait(`${q("[data-battle-move]:not([aria-disabled=true])")} !== null`);
				const { x, y, wide } = await hand.browser.evaluate<{ x: number; y: number; wide: number }>(`(() => {
					const info = ${q(`[data-battle-about='${about}']`)};
					info.scrollIntoView({ block: "center" });
					const { left, top, width, height } = info.getBoundingClientRect();
					return { x: left + width / 2, y: top + height / 2, wide: Math.min(width, height) };
				})()`);
				assert.ok(wide >= 36, `${wide} px`);
				await hand.browser.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
				await hand.browser.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
				await hand.browser.wait(`/(hit|gift) \\d+/.test(${q(`[data-battle-about-open='${about}']`)}?.innerText)`);
			}
			assert.match(await two.text("[data-battle-said]"), /What does/);
			assert.ok(await second.evaluate(fits), "with it open too");
			await second.wait(`(() => {
				const clock = ${q("[role=timer]")}.getBoundingClientRect();
				const over = document.elementFromPoint((clock.left + clock.right) / 2, (clock.top + clock.bottom) / 2);
				return ${q("[role=timer]")}.contains(over);
			})()`);
			await two.shot("habilidad-batalla-celular");
			await one.browser.evaluate(`${q("[data-battle-about='2']")}.focus()`);
			for (const type of ["keyDown", "keyUp"])
				await one.browser.call("Input.dispatchKeyEvent", {
					type,
					key: "Enter",
					code: "Enter",
					text: "\r",
					windowsVirtualKeyCode: 13,
				});
			await one.has("[data-battle-about-open='2']");
			assert.equal(
				await one.browser.evaluate(`${q("[data-battle-about='2']")}.getAttribute("aria-expanded")`),
				"true",
			);
			await one.shot("ataque-batalla");
			await one.browser.call("Input.dispatchKeyEvent", {
				type: "keyDown",
				key: "Escape",
				code: "Escape",
				windowsVirtualKeyCode: 27,
			});
			await one.gone("[data-battle-about-open]");
			assert.deepEqual(
				[await one.browser.evaluate(`document.activeElement?.dataset.battleAbout`), here()],
				["2", 2],
				"the keyboard stays there",
			);
			assert.equal(await one.browser.evaluate(`${q("[data-battle-fight]")}.dataset.battleTurn`), "1");

			// One chose: it waits, and the other isn't told what.
			await one.browser.evaluate(`${q("[data-battle-move='0']")}.focus()`);
			await one.press("[data-battle-move='0']");
			await one.browser.wait(`${q("[data-battle-said]")}.innerText.startsWith("Esperando a Beto")`);
			assert.equal(await second.evaluate(`${q("[data-battle-fight]")}.dataset.battleTurn`), "1");
			await two.press("[data-battle-move='1']");
			await one.browser.wait(`${q("[data-battle-fight]")}.dataset.battleTurn === "2"`);
			await one.browser.wait(`${q("[data-battle-move]:not([aria-disabled=true])")} !== null`);
			await two.browser.wait(`${q("[data-battle-move]:not([aria-disabled=true])")} !== null`);
			const health = ({ browser }: Hands, who: string) =>
				browser.evaluate<string>(`${q(`[data-battle-box=${who}] [data-battle-hp]`)}.dataset.battleHp`);
			assert.deepEqual(
				[await health(one, "you"), await health(one, "rival")],
				[await health(two, "rival"), await health(two, "you")],
				"both see the same",
			);

			assert.equal(
				await one.browser.evaluate(`document.activeElement?.dataset.battleMove`),
				"0",
				"the keyboard stays where it was, turn after turn",
			);

			// Reloaded, it is where it was, and nothing is told again.
			const mine = await health(two, "you");
			await second.reload();
			await two.has("[data-battle-fight=on] [data-battle-move]:not([aria-disabled=true])");
			assert.equal(await health(two, "you"), mine);
			await one.shot("dos-personas-a");
			await two.shot("dos-personas-b");

			const turns = await toTheEnd(one, two);
			assert.ok(turns > 1);
			const ends = await Promise.all(
				[one, two].map(({ browser }) => browser.evaluate<string>(`${q("[data-battle-end]")}.dataset.battleEnd`)),
			);
			assert.deepEqual([...ends].sort(), ["lost", "won"]);
			await one.press("[data-battle-again]");
			await two.has("[data-battle-wants]");
			await two.shot("revancha");
			await two.press("[data-battle-again]");
			await one.has("[data-battle-fight=on]");
			await two.has("[data-battle-fight=on]");

			// Beto goes to something else: Ana is told, and in a minute she won.
			await second.open("about:blank");
			await one.has("[data-battle-gone]");
			assert.match(await one.text("[data-battle-gone]"), /Beto se fue/);
			await one.shot("se-fue");
			await one.browser.wait(`${q("[data-battle-end=won]")} !== null`);
			assert.match(await one.text("[data-battle-end]"), /Se fue por más de un minuto/);
			await one.press("[data-battle-back]");
			await one.has("[data-battle-past] li:nth-child(2)");
			assert.equal(here(), 1);

			// Alone, the machine is offered; and what is asked for, once.
			await one.press("[data-battle-seek]");
			await one.browser.wait(`${q("[data-battle-seeking]")}.innerText.includes("contra la máquina")`);
			await one.press("[data-battle-seeking] [data-battle-machine]");
			await one.has("[data-battle-fight=on]");
			assert.equal(new Set(fake.asked).size, fake.asked.length);

			// Somewhere else in Pi: not there any more.
			await one.browser.evaluate(`history.back()`);
			await one.gone("[data-battle-page]");
			await pause(300);
			assert.equal(here(), 0);
			assert.deepEqual([page.browser.errors, t.errors, t.pageErrors], [[], [], []]);
		} catch (error) {
			await one.shot("fallo-a").catch(() => undefined);
			await second?.screenshot(join(SHOTS, "fallo-b.png")).catch(() => undefined);
			console.log(page.browser.errors, second?.errors, t.errors, t.pageErrors);
			throw error;
		} finally {
			fake.stop();
			await second?.close().catch(() => undefined);
			await page.close(context);
		}
	},
);

it(
	"with less movement asked for, nothing moves and everything is told",
	{ skip: BROWSER_SKIP, timeout: 120_000 },
	async () => {
		const fake = api();
		const page = await openPage(
			{ plugins: [BATTLE, LOOK], as: owner, viewport: PHONE, colorScheme: "light" },
			context,
		);
		const one = hands(page.browser);
		try {
			await page.browser.call("Emulation.setEmulatedMedia", {
				features: [{ name: "prefers-reduced-motion", value: "reduce" }],
			});
			await speak(page.server, page.as, "es");
			// Nothing kept, and no PokéAPI: it says so, and is tried again at a press.
			fake.down(true);
			await page.open(path(await piOf(page.server)));
			await one.open();
			await one.has("[data-battle-unreachable=none]");
			assert.match(await one.text("[data-battle-unreachable]"), /No se llega a PokéAPI/);
			await one.shot("sin-red");
			await one.press("[data-battle-retry]");
			await one.browser.wait(`${q("[data-battle-retry]")} !== null`);
			fake.down(false);
			await one.press("[data-battle-retry]");
			await one.has("[data-battle-team]");
			await page.browser.wait(`${q("[data-title-bar-title]")}?.innerText.trim() === "Batalla"`);
			await one.press("[data-battle-machine]");
			await one.press("[data-battle-move='0']");
			let moving = 0;
			for (let times = 0; times < 25; times++) {
				moving = Math.max(
					moving,
					await page.browser.evaluate(`${q("[data-battle-fight]")}.getAnimations({ subtree: true }).length`),
				);
				await pause(80);
			}
			assert.equal(moving, 0);
			await page.browser.wait(`${q("[data-battle-fight]")}.dataset.battleTurn === "2"`);
			await one.press("[data-battle-move]:not([aria-disabled=true])");
			await page.browser.wait(`${q("[data-battle-give-up]")} !== null`);
			await one.press("[data-battle-give-up]");
			await page.browser.wait(`document.activeElement?.closest("[data-battle-fight] button") != null`);
			await one.press("[data-battle-give-up-yes]");
			await one.has("[data-battle-end=lost]");
			await page.browser.wait(`document.activeElement?.closest("[data-battle-end]") != null`);
			await one.shot("final-claro");
			assert.deepEqual(page.browser.errors, []);
		} finally {
			fake.stop();
			await page.close(context);
		}
	},
);
