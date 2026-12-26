// The section and a machine's detail in a real browser. PI_ROAM_SHOTS: where the pictures go.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type Static } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { MyPreferences, type PreferenceKey } from "@earendil-works/pi-roam/v1/preferences";
import {
	BROWSER_SKIP,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	SHOTS,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { type Figures, shared } from "./machines/contract.ts";
import { asPerson, eventually, MACHINES, machine, piOf, ROOT } from "./world.ts";

const LOOK = fileURLToPath(new URL("../../pi-ram4-look/", import.meta.url));
const HOUR = 3_600_000;
const SECTION = "[data-machine-usage]";
const DETAIL = "[data-machine-detail]";
const row = (id: string) => `[data-machine="${id}"]`;
const count = (selector: string) => `document.querySelectorAll(${JSON.stringify(selector)}).length`;
const text = (selector: string) => `(document.querySelector(${JSON.stringify(selector)})?.textContent ?? "")`;
const label = (selector: string) => `document.querySelector(${JSON.stringify(selector)}).ariaLabel`;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** A machine at work: its CPU goes up and down by the time of day. */
const busy =
	(base: number, wide: number, figures: Omit<Figures, "cpu">) =>
	(at: number): Figures => {
		const x = at / 60_000;
		const wave = Math.sin(x / 3 + base) + Math.sin(x * 1.7) * 0.5 + Math.sin(x * 7.3 + base) * 0.4;
		const left = figures.left * (1 + 0.12 * Math.sin(x / 9 + base));
		return { ...figures, left, cpu: Math.round(Math.max(1, Math.min(100, base + wide * wave))) };
	};
const SMALL = { memory: 7_800, disk: 74_000 };

/** A Pi with six machines and an hour behind them. */
async function start(viewport: Viewport, colorScheme: "light" | "dark", language = "es") {
	await mkdir(SHOTS, { recursive: true });
	const page = await openPage({ plugins: [ROOT, MACHINES, LOOK], as: owner, viewport, colorScheme }, context);
	const { server: t, browser, as: who } = page;
	const key = "pi.chrome.language" as Static<typeof PreferenceKey>;
	await t.host.root(
		async (ctx) => (await ctx.get(MyPreferences, { key })).set({ version: 1, value: language }, ctx),
		context,
		{ principal: who },
	);
	const pi = await piOf(t);
	const add = (name: string, says: Parameters<typeof machine>[4]) => machine(t, who, pi, name, says);
	const ids = {
		taller: await add("taller", busy(42, 24, { ...SMALL, left: 3_100, diskLeft: 21_000 })),
		full: await add("oficina", busy(68, 20, { ...SMALL, left: 330, diskLeft: 3_100 })),
		nube: await add(
			"servidor-de-pruebas-largo",
			busy(12, 7, { memory: 11_900, left: 8_400, disk: 190_000, diskLeft: 120_000 }),
		),
		off: await add("notebook", "off"),
	};
	// An hour goes by in a few seconds, with nobody at the page yet.
	const real = Date.now;
	let shift = -HOUR;
	Date.now = () => real() + shift;
	shared().hurry = true;
	const warp = setInterval(() => {
		shift = Math.min(0, shift + 10_000);
	}, 10);
	try {
		await asPerson(t, who, pi, async (usage, ctx) => {
			const watch = await usage.machines.watch(ctx);
			watch.start(async () => undefined);
			await eventually("the hour", () => shift === 0, 60);
			// Off for as long as the hour, as far as this Pi knows.
			await eventually("the machine that is off", () => watch.value.length > 0);
			await watch.stop();
		});
	} finally {
		clearInterval(warp);
		shared().hurry = false;
		Date.now = real;
	}
	return {
		...{ page, browser, t, ids, who, pi },
		shot: (name: string) => browser.screenshot(join(SHOTS, `${name}.png`)),
		close: () => page.close(context),
	};
}
type World = Awaited<ReturnType<typeof start>>;
const ready = ({ browser, ids }: World, off = "sin conexión desde") =>
	browser.wait(
		`${text(row(ids.taller))}.includes("%") && ${text(row(ids.off))}.includes(${JSON.stringify(off)}) && ${count(`${row(ids.full)} svg`)} >= 3`,
	);
/** Whether nothing in `selector` is wider than its room. */
const fits = (selector: string) =>
	`[...document.querySelectorAll(${JSON.stringify(selector)})].every((each) => each.scrollWidth <= each.clientWidth + 1)`;
const running = (id: MachineId) => shared().running.get(id) ?? 0;

it("a desktop, dark: the rows, the fold, and what is measured", { skip: BROWSER_SKIP }, async () => {
	const world = await start(DESKTOP, "dark");
	const { page, browser, ids, shot, close } = world;
	try {
		await page.open(`/?app=${CodingApp}`);
		await ready(world);
		assert.equal(await browser.evaluate(count(SECTION)), 1, "one entry in the sidebar");
		assert.match(
			await browser.evaluate<string>(label(row(ids.taller))),
			/^taller: CPU \d+%, memoria \d+% en uso\. CPU en los últimos 10 minutos: entre \d+% y \d+%$/,
		);
		assert.match(
			await browser.evaluate<string>(text(row(ids.full))),
			/Poca memoria: quedan \d+ MB.*Poco disco: quedan 3 GB/,
		);
		assert.equal(await browser.evaluate(count(`${row(ids.off)} svg`)), 0);
		assert.doesNotMatch(await browser.evaluate<string>(text(row(ids.off))), /%/, "no figure of one that is off");
		assert.ok(await browser.evaluate(fits(`${SECTION}, ${SECTION} *:not(svg, svg *, [class*=name])`)));
		await shot("escritorio-oscuro-barra");
		// A figure that changes draws its own row and nothing else of the sidebar.
		await browser.evaluate(`(() => {
			window.changed = new Set();
			new MutationObserver((all) => all.forEach(({ target }) => {
				const at = target.nodeType === 1 ? target : target.parentElement;
				window.changed.add(at.closest("${SECTION}") ? "section" : at.closest("[data-coding-rail]") ? "rail" : "page");
			})).observe(document.querySelector("[data-coding-rail]"), { subtree: true, childList: true, attributes: true, characterData: true });
		})()`);
		await pause(8_000);
		assert.deepEqual(await browser.evaluate("[...window.changed]"), ["section"]);

		// By the keyboard: the detail, and back.
		await browser.evaluate(`document.querySelector('${row(ids.taller)}').focus()`);
		await browser.enter();
		await browser.wait(`${count(`${DETAIL} [role=img]`)} === 2 && ${text(DETAIL)}.includes("promedio")`);
		await browser.wait(`${text(DETAIL)}.includes("Sesiones trabajando acáninguna")`);
		assert.match(
			await browser.evaluate<string>(label(`${DETAIL} [role=img]`)),
			/^CPU en la última hora: \d+% de promedio, \d+% como máximo/,
		);
		await pause(600);
		await shot("escritorio-oscuro-detalle");
		assert.equal(
			await browser.evaluate(
				`[...document.querySelectorAll("${DETAIL} *, ${SECTION} *")].filter((each) => getComputedStyle(each).borderTopLeftRadius !== "0px").map((each) => each.outerHTML.slice(0, 80)).join()`,
			),
			"",
			"every corner is square",
		);
		await browser.escape();
		await browser.wait(`${count(DETAIL)} === 0`);
		assert.ok(await browser.evaluate(`document.activeElement === document.querySelector('${row(ids.taller)}')`));

		await browser.evaluate(`document.querySelector('${row(ids.full)}').click()`);
		await browser.wait(`${text(DETAIL)}.includes("promedio")`);
		await pause(600);
		await shot("escritorio-oscuro-detalle-problema");
		await browser.back();
		await browser.wait(`${count(DETAIL)} === 0`);

		// Folded, nothing runs on the machines; kept over a reload.
		assert.equal(running(ids.taller), 1);
		await browser.evaluate(`document.querySelector("${SECTION} [aria-expanded]").click()`);
		await browser.wait(`document.querySelector("${SECTION}").dataset.machineUsage === "folded"`);
		await eventually("it stops", () => running(ids.taller) === 0);
		await shot("escritorio-oscuro-plegada");
		await browser.reload();
		await browser.wait(`document.querySelector("${SECTION}")?.dataset.machineUsage === "folded"`);
		await pause(1_500);
		assert.equal(running(ids.taller), 0);
		await browser.evaluate(`document.querySelector("${SECTION} [aria-expanded]").click()`);
		await ready(world);
		// Behind another tab, neither.
		await browser.evaluate(`(() => {
			Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
			document.dispatchEvent(new Event("visibilitychange"));
		})()`);
		await eventually("hidden, it stops", () => running(ids.taller) === 0);
		assert.doesNotMatch(await browser.evaluate<string>(text(row(ids.taller))), /%/, "no old figure as of now");
		await browser.evaluate(`(() => {
			delete document.visibilityState;
			document.dispatchEvent(new Event("visibilitychange"));
		})()`);
		await ready(world);
		assert.deepEqual(browser.errors, []);
	} finally {
		await close();
	}
});

it("a desktop, light, in English", { skip: BROWSER_SKIP }, async () => {
	const world = await start(DESKTOP, "light", "en");
	const { page, browser, ids, shot, close } = world;
	try {
		await page.open(`/?app=${CodingApp}`);
		await ready(world, "offline since");
		await shot("escritorio-claro-barra-en");
		await browser.evaluate(`document.querySelector('${row(ids.nube)}').click()`);
		await browser.wait(`${text(DETAIL)}.includes("average")`);
		await pause(600);
		await shot("escritorio-claro-detalle-en");
		await browser.escape();
		await browser.wait(`${count(DETAIL)} === 0`);
		await browser.evaluate(`document.querySelector('${row(ids.off)}').click()`);
		await browser.wait(`${text(DETAIL)}.includes("It doesn't answer")`);
		await browser.wait(`${text(DETAIL)}.includes("No data of the last hour yet")`);
		await pause(600);
		await shot("escritorio-claro-detalle-sin-conexion-en");
	} finally {
		await close();
	}
});

for (const [scheme, name] of [
	["dark", "oscuro"],
	["light", "claro"],
] as const)
	it(`a phone, ${scheme}: only with its drawer open`, { skip: BROWSER_SKIP }, async () => {
		const world = await start(PHONE, scheme);
		const { page, browser, ids, shot, close } = world;
		try {
			await page.open(`/?app=${CodingApp}`);
			await browser.wait(`${count("[data-coding-open-rail], [data-title-bar] button")} > 0`);
			await eventually("the hour's look is over", () => running(ids.taller) === 0);
			await pause(2_000);
			assert.equal(running(ids.taller), 0, "the drawer is closed: nothing is measured");
			await browser.swipe(100, 400, 360, 400);
			await ready(world);
			assert.equal(running(ids.taller), 1);
			assert.ok(
				await browser.evaluate(
					`document.documentElement.scrollWidth <= 390 && ${fits(`${SECTION}, ${SECTION} button`)}`,
				),
			);
			assert.ok((await browser.box(row(ids.taller))).height >= 40);
			await pause(600);
			await shot(`celular-${name}-barra`);
			await browser.click(row(ids.full));
			await browser.wait(`${text(DETAIL)}.includes("promedio")`);
			assert.ok(await browser.evaluate(`document.documentElement.scrollWidth <= 390 && ${fits(DETAIL)}`));
			await pause(800);
			await shot(`celular-${name}-detalle`);
		} finally {
			await close();
		}
	});
