// RAM4's look in a real browser: its colors in both themes, its type, the mini at work. PI_ROAM_SHOTS: where the
// pictures go. Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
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
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";

import { COLORS, PALETTES, PI_COLORS } from "../palettes.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const FIELD = "[data-composer-field] [contenteditable]";
/** Without its sheet the page is Pi's own, and a wait for the look's colors has no end. */
const FAILED = `document.querySelectorAll("[data-plugins-chip=failed]").length`;
const ANSWER = `## Se cayó la búsqueda

Ya la estoy levantando. El problema está en \`search.ts\`, y [acá está el detalle](https://ram4.dev).

1. Bajó de **900 a 120 ms**.
2. Falta un test.

\`\`\`ts
// juntando todo
export async function deploy(name: string) {
	const services = await collect({ name, retries: 4 });
	return services.length > 0 ? "listo" : "se rompió";
}
\`\`\`
`;

async function start(viewport: Viewport, ...beside: string[]) {
	await mkdir(SHOTS, { recursive: true });
	const page = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER, ...beside], as: owner, viewport }, context);
	const { browser } = page;
	const pi = await page.server.host.root(
		async (ctx: Ctx<PiRoamPrincipal>) => (await ctx.get(Things, {})).pi({}, ctx),
		context,
	);
	const provider = await testModelProvider(
		page.server,
		{ workspace: pi, by: page.as, script: [callAnswer("bash", { command: "sleep 6" }), ANSWER] },
		context,
	);
	const session = await page.server.host.root(async (ctx: Ctx<PiRoamPrincipal>) => {
		const things = await ctx.get(Things, {});
		const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } };
		const by = { kind: "person", person: page.as.person } as const;
		return (
			await makeWorkspace(things, SessionWorkspace, { workspace: pi, name: "Buscador", input, by } as never, ctx)
		).workspace;
	}, context);
	return { ...page, session, shot: (name: string) => browser.screenshot(join(SHOTS, `${name}.png`)) };
}
/** What `property` computes to on `selector`. */
const css = (selector: string, property: string) =>
	`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).getPropertyValue(${JSON.stringify(property)})`;

it("both themes, the type and the bar", { skip: BROWSER_SKIP }, async () => {
	const page = await start(DESKTOP);
	const { browser, shot } = page;
	try {
		await page.open(`/?app=${CodingApp}`);
		await browser.wait(`document.querySelector("[data-coding-start-composer]") !== null`);
		assert.equal(await browser.evaluate(FAILED), 0, "the plugin loads");
		for (const [scheme, canvas, hex] of [
			["light", "rgb(243, 238, 255)", "#f3eeff"],
			["dark", "rgb(16, 16, 24)", "#101018"],
		] as const) {
			await browser.colorScheme(scheme);
			await browser.wait(`${css("body", "background-color")} === "${canvas}"`);
			await browser.wait(`document.head.querySelector("meta[name=theme-color]").content === "${hex}"`);
			await new Promise((done) => setTimeout(done, 1200));
			await shot(`inicio-${scheme}`);
		}
		assert.match(await browser.evaluate<string>(css("[data-coding-pi-settings] svg", "mask-image")), /icons/);
		const places = await browser.evaluate<string[]>(
			`["new", "pi-settings", "rail-collapse", "inbox-entry"].map((name) => getComputedStyle(document.querySelector("[data-coding-" + name + "] svg")).maskPosition)`,
		);
		assert.equal(new Set(places).size, places.length, "each icon is its own");
		assert.equal(await browser.evaluate(css("[data-coding-start]", "position")), "relative", "its ground is its own");
		assert.match(await browser.evaluate<string>(css("body", "font-family")), /^"?Rubik/);
		assert.ok(await browser.evaluate(`document.fonts.check("16px Rubik")`));
	} finally {
		await page.close(context);
	}
});

it("a session: the answer, and the mini while it works", { skip: BROWSER_SKIP }, async () => {
	const page = await start(DESKTOP);
	const { browser, shot, session } = page;
	try {
		await page.open(`/at/w/${session}?app=${CodingApp}`);
		await browser.wait(`document.querySelector("${FIELD}") !== null`);
		await browser.evaluate(`(() => {
			window.landed = 0;
			new MutationObserver((marks) => (window.landed += marks.length)).observe(document.body, {
				attributeFilter: ["data-ram4-arrived"],
				subtree: true,
			});
		})()`);
		await browser.type(FIELD, "¿Qué pasó con la búsqueda?");
		await browser.enter();
		const mini = "[data-transcript-working] [data-working]";
		await browser.wait(`document.querySelector("${mini}") !== null`);
		assert.equal(await browser.evaluate("window.landed"), 1, "it lands once");
		assert.match(await browser.evaluate<string>(css(mini, "background-image")), /^url\(/);
		assert.equal(await browser.evaluate<string>(css(mini, "inline-size")), "28px");
		await browser.wait(`document.querySelector("[data-session-mark=working] [data-ram4-mini]") !== null`);
		await new Promise((done) => setTimeout(done, 800));
		await shot("trabajando-light");
		const image = await browser.evaluate<string>(css(mini, "background-image"));
		const at = await browser.evaluate<string>(css(mini, "background-position-x"));
		await browser.wait(`${css(mini, "background-position-x")} !== "${at}"`);
		await browser.colorScheme("dark");
		await new Promise((done) => setTimeout(done, 400));
		assert.equal(await browser.evaluate(css(mini, "background-image")), image, "the mini in both themes");
		assert.equal(await browser.evaluate(css(mini, "background-color")), "rgba(0, 0, 0, 0)", "nothing behind it");
		assert.match(await browser.evaluate<string>(css(mini, "filter")), /^drop-shadow/, "a light edge on its shape");
		await shot("trabajando-dark");
		await browser.colorScheme("light");
		await browser.wait(
			`document.querySelector("pre") !== null && document.querySelector("[data-composer-stop]") === null`,
		);
		const foot = "[data-transcript-answer-foot][data-arrived]";
		await browser.wait(`document.querySelector("${foot}") !== null`);
		await new Promise((done) => setTimeout(done, 700));
		await shot("festejo");
		await browser.wait(`getComputedStyle(document.querySelector("${foot}"), "::after").visibility === "hidden"`);
		await new Promise((done) => setTimeout(done, 1500));
		await shot("sesion-light");
		// Share waits for the pointer on the composer, and goes with it.
		const share = css("[data-coding-here-share]", "opacity");
		await browser.wait(`document.querySelector("[data-coding-here-share]") !== null`);
		const pointer = async (selector: string) => {
			const { x, y, width, height } = await browser.box(selector);
			await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + width / 2, y: y + height / 2 });
		};
		await pointer("pre");
		await browser.wait(`${share} === "0"`);
		await pointer(FIELD);
		await browser.wait(`${share} === "1"`);
		await pointer("pre");
		await browser.wait(`${share} === "0"`);
		await browser.colorScheme("dark");
		await new Promise((done) => setTimeout(done, 400));
		await shot("sesion-dark");
		// A message that is not new, and the mini asleep, which only subagents at rest show.
		await new Promise((done) => setTimeout(done, 10_000));
		await browser.reload();
		await browser.wait(`document.querySelector("pre") !== null`);
		assert.equal(
			await browser.evaluate(`document.querySelectorAll("[data-ram4-arrived]").length`),
			0,
			"an old one stays",
		);
		await browser.evaluate(`(() => {
			const asleep = document.createElement("span");
			asleep.ariaHidden = "true";
			asleep.dataset.ram4Mini = "";
			document.querySelector("[data-transcript-answer-foot]").append(asleep);
		})()`);
		const asleep = "[data-transcript-answer-foot] [data-ram4-mini]";
		for (const x of ["-28px", "-56px"]) await browser.wait(`${css(asleep, "background-position-x")} === "${x}"`);
		await shot("dormido");
	} finally {
		await page.close(context);
	}
});

it("the start has its scene until the first message is sent", { skip: BROWSER_SKIP }, async () => {
	const page = await start(DESKTOP);
	const { browser, shot } = page;
	const scene = `document.querySelector("[data-ram4-scene]")`;
	const drawn = `${scene}.querySelector("pre").textContent`;
	const lines = `${drawn}.split("\\n").length`;
	try {
		await browser.colorScheme("dark");
		await page.open(`/?app=${CodingApp}`);
		await browser.wait(`${scene} !== null`);
		const first = await browser.evaluate<string>(drawn);
		assert.match(first, /[=+*#]/, "dark enough to be hills, at any moment of their way");
		await browser.wait(`${drawn} !== ${JSON.stringify(first)}`);
		await new Promise((done) => setTimeout(done, 2_000));
		await shot("inicio-colinas");

		// Writing keeps it, under the field: what grows takes its room.
		const clear = `${scene}.getBoundingClientRect().top >= document.querySelector("[data-coding-start-composer]").getBoundingClientRect().bottom`;
		assert.equal(await browser.evaluate(clear), true);
		await browser.type(FIELD, "Contame qué hay en esta carpeta");
		await new Promise((done) => setTimeout(done, 600));
		assert.equal(await browser.evaluate(clear), true, "it stays while one writes");
		assert.equal(await browser.evaluate(lines), 13);
		await browser.call("Emulation.setDeviceMetricsOverride", {
			width: 1280,
			height: 420,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await browser.wait(`${scene} === null`);
		await browser.call("Emulation.setDeviceMetricsOverride", {
			width: 1280,
			height: 800,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await browser.wait(`${scene} !== null`);

		await browser.click("[data-composer-send]");
		await browser.wait(`document.querySelector("[data-coding-session]") !== null && ${scene} === null`);
	} finally {
		await page.close(context);
	}
});

it("the palettes: picked in the settings, worn at once and kept", { skip: BROWSER_SKIP }, async () => {
	const page = await start(DESKTOP);
	const { browser, shot, session } = page;
	const body = css("body", "background-color");
	const rgb = (hex: string) => `rgb(${[1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)).join(", ")})`;
	const option = (name: string) => `[data-ram4-palettes] input[value=${name}]`;
	try {
		await browser.colorScheme("dark");
		await page.open("/?modal=pi.chrome.me/preferences");
		await browser.wait(`document.querySelector("[data-ram4-palettes]") !== null`);
		assert.equal(await browser.evaluate(FAILED), 0, "the plugin loads");
		assert.equal(await browser.evaluate(`document.querySelector("${option("ram4")}").checked`), true);
		for (const name of [...PALETTES].reverse()) {
			// Asked again while Pi hasn't connected the preferences yet: it answers "try again".
			await browser.wait(`(() => {
				const { checked } = document.querySelector("${option(name)}");
				if (!checked) document.querySelector("${option(name)}").click();
				return checked;
			})()`);
			// Pi's own tokens are written in oklch: with its palette the page is on them, not on a copy.
			await browser.wait(
				name === PI_COLORS ? `${body}.startsWith("oklch")` : `${body} === "${rgb(COLORS[name].canvas[1])}"`,
			);
			await browser.wait(`!document.documentElement.hasAttribute("data-ram4-sweep")`);
		}
		await shot("paletas-dark");
		await browser.colorScheme("light");
		await new Promise((done) => setTimeout(done, 400));
		await shot("paletas-light");

		await browser.evaluate(`document.querySelector("${option("brasa")}").click()`);
		await browser.wait(`${body} === "${rgb(COLORS.brasa.canvas[0])}"`);
		// Saved: a new page wears it, before its plugins' code runs and after the preference answered.
		await browser.wait(`localStorage.getItem("ram4.look.remembered-palette") === "brasa"`);
		await page.open(`/at/w/${session}?app=${CodingApp}`);
		await browser.wait(`document.querySelector("${FIELD}") !== null`);
		await new Promise((done) => setTimeout(done, 800));
		assert.equal(await browser.evaluate(body), rgb(COLORS.brasa.canvas[0]));
		assert.match(await browser.evaluate<string>(`document.querySelector("link[rel=icon]").href`), /bf330f/);
	} finally {
		await page.close(context);
	}
});

it("a phone", { skip: BROWSER_SKIP }, async () => {
	const page = await start(PHONE);
	const { browser, shot } = page;
	try {
		await page.open(`/?app=${CodingApp}`);
		await browser.wait(`document.querySelector("[data-coding-start-composer]") !== null`);
		assert.equal(await browser.evaluate(FAILED), 0, "the plugin loads");
		await new Promise((done) => setTimeout(done, 1200));
		assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"), "nothing overflows");
		await shot("celular");
	} finally {
		await page.close(context);
	}
});

it("an app's page is the main view: the canvas, not a panel's ground", { skip: BROWSER_SKIP }, async () => {
	const page = await start(DESKTOP, join(ROOT, "../pi-mail"));
	const { browser } = page;
	try {
		await page.open(`/at/w/${page.session}?app=${CodingApp}`);
		await browser.click("[data-mail-open]");
		await browser.wait(`document.querySelector("[data-mail-add-gmail]") !== null`);
		const canvas = "--semantic-color-background-canvas";
		const [board, rail] = [css("[data-mail-board]", canvas), css("[data-coding-sidebar]", canvas)];
		assert.notEqual(await browser.evaluate(board), await browser.evaluate(rail));
		assert.equal(await browser.evaluate(board), await browser.evaluate(css(":root", canvas)));
		// Nothing of the look keeps on moving there: what waits for a page to be still would wait forever.
		await browser.settled("[data-mail-board]");
		await page.shot("app");
	} finally {
		await page.close(context);
	}
});
