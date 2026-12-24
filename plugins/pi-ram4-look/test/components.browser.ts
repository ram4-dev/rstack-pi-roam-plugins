// What people act with, dressed: each component's look, and that it still works. PI_ROAM_SHOTS: where the pictures go.
// Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { mkdir, rm } from "node:fs/promises";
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
import { COLORS, PALETTE_MARK, PALETTES } from "../palettes.ts";
import { componentsPage } from "./components.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
/** A request where it was asked: Pi marks its card so. */
const CARD = "[data-reveal-border]";
const at = (name: string) => `[data-try="${name}"]`;
const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
const css = (selector: string, property: string, part = "") =>
	`getComputedStyle(${q(selector)}, ${JSON.stringify(part)}).getPropertyValue(${JSON.stringify(property)})`;
const rgb = (hex: string) =>
	`rgb(${[1, 3, 5].map((from) => Number.parseInt(hex.slice(from, from + 2), 16)).join(", ")})`;
/** What has a round corner and shows, but for a choice of one, which is round. */
const ROUND = `[...document.querySelectorAll("[data-components], [data-components] *, [data-try], [data-try] *")].flatMap((each) =>
	["", "::before", "::after"].flatMap((part) => {
		const { borderTopLeftRadius: corner, content } = getComputedStyle(each, part);
		const drawn = part === "" ? each.checkVisibility() : content !== "none";
		return !drawn || corner === "0px" || each.closest("[role=radio], [type=radio]") !== null ? [] : [each.className + part + " " + corner];
	}))`;
const still = () => new Promise((done) => setTimeout(done, 350));

type Browser = Awaited<ReturnType<typeof openPage>>["browser"];
/** One key pressed where the focus is. */
async function key(browser: Browser, name: string, code: number) {
	const press = { code: name, key: name, windowsVirtualKeyCode: code };
	await browser.call("Input.dispatchKeyEvent", { type: "keyDown", ...press });
	await browser.call("Input.dispatchKeyEvent", { type: "keyUp", ...press });
}

async function start(viewport: Viewport) {
	await mkdir(SHOTS, { recursive: true });
	const beside = await componentsPage();
	const page = await openPage({ plugins: [ROOT, beside], as: owner, viewport }, context);
	await page.browser.colorScheme("dark");
	await page.open("/?components");
	await page.browser.wait(`${q("[data-components]")} !== null`);
	return {
		...page,
		shot: (name: string) => page.browser.screenshot(join(SHOTS, `${name}.png`)),
		end: async () => {
			await page.close(context);
			await rm(beside, { recursive: true });
		},
	};
}

it("on a computer: the controls line up, and what is chosen takes the stroke", { skip: BROWSER_SKIP }, async () => {
	const { browser, shot, end } = await start(DESKTOP);
	const read = <T = string>(...what: Parameters<typeof css>) => browser.evaluate<T>(css(...what));
	try {
		const height = (name: string) => browser.evaluate<number>(`${q(at(name))}.getBoundingClientRect().height`);
		for (const name of ["primary", "secondary", "list", "field"]) assert.equal(await height(name), 34, name);
		assert.match(await read(at("pending"), "animation-name", "::before"), /work/, "pixels while it works");
		assert.equal(await read(at("pending"), "opacity"), "1");
		assert.equal(await read(at("secondary"), "background-color"), rgb(COLORS.ram4.raised[1]), "a quiet fill");
		assert.match(await read(at("failed"), "content", "::before"), /""/, "a state has its pixel");

		const box = (part: string) => browser.evaluate<number>(`Number.parseFloat(${css(at("segments"), "left", part)})`);
		const first = await box("::before");
		assert.deepEqual(await browser.evaluate(ROUND), [], "every corner is square");
		assert.notEqual(
			await read("[role=radio]", "border-top-left-radius", "::before"),
			"0px",
			"but for a choice of one",
		);
		await shot("componentes-dark");
		await browser.click(at("segment-last"));
		await still();
		assert.ok((await box("::before")) > first + 80, "its ground went to the last one");

		await browser.click(at("list"));
		await browser.wait(`${q(`${at("list-popup")} [data-selected]`)} !== null`);
		await still();
		assert.match(await read(`${at("list-popup")} [data-selected] > div`, "mask-image", "::after"), /url/);
		assert.deepEqual(await browser.evaluate(ROUND), [], "its list too");
		await shot("lista-dark");
		await key(browser, "ArrowDown", 40);
		await key(browser, "Enter", 13);
		await browser.wait(`${q(at("list"))}.textContent.includes("Destacados")`);
		await still();

		await browser.click(at("menu"));
		await browser.wait(`${q("[role=menuitem]")} !== null`);
		await still();
		await shot("menu-dark");
		await key(browser, "Escape", 27);

		await browser.click(at("switch"));
		await browser.wait(`${q(at("switch"))}.getAttribute("aria-checked") === "false"`);

		await browser.click(at("window"));
		await browser.wait(`${q(at("window-open"))} !== null`);
		await still();
		assert.deepEqual(await browser.evaluate(ROUND), [], "and a window");
		await shot("ventana-dark");
		await key(browser, "Escape", 27);
		await browser.wait(`${q(at("window-open"))} === null`);

		await browser.colorScheme("light");
		for (const name of PALETTES) {
			for (const scheme of ["light", "dark"] as const) {
				await browser.colorScheme(scheme);
				await browser.evaluate(`document.documentElement.setAttribute("${PALETTE_MARK}", "${name}")`);
				await still();
				await shot(`componentes-${name}-${scheme}`);
			}
		}
	} finally {
		await end();
	}
});

it("on a phone: larger, and a window comes from below", { skip: BROWSER_SKIP }, async () => {
	const { browser, shot, end } = await start(PHONE);
	try {
		assert.equal(await browser.evaluate(`${q(at("primary"))}.getBoundingClientRect().height`), 40);
		await shot("componentes-celular");
		await browser.evaluate(`${q(at("window"))}.click()`);
		await browser.wait(`${q(at("window-open"))} !== null`);
		await still();
		assert.equal(await browser.evaluate(`${q(at("window-open"))}.getBoundingClientRect().bottom - innerHeight`), 0);
		await shot("ventana-celular");
	} finally {
		await end();
	}
});

it("a request says who asks and what, with no icon", { skip: BROWSER_SKIP }, async () => {
	const page = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
	const { browser, server } = page;
	try {
		const session = await server.host.root(async (ctx: Ctx<PiRoamPrincipal>) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const ask = { question: "¿Mergeo la PR #57?", why: "Tres archivos, con los checks en verde." };
			const script = [
				callAnswer("codemode", { code: `return await tools.pi__things__workspace__ask(${JSON.stringify(ask)})` }),
				"Espero tu respuesta.",
			];
			const provider = await testModelProvider(server, { workspace: pi, by: page.as, script }, context);
			const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } };
			const by = { kind: "person", person: page.as.person } as const;
			return (
				await makeWorkspace(things, SessionWorkspace, { workspace: pi, name: "Infra", input, by } as never, ctx)
			).workspace;
		}, context);
		await browser.colorScheme("dark");
		await page.open(`/at/w/${session}?app=${CodingApp}`);
		await browser.type("[data-composer-field] [contenteditable]", "Revisá la PR");
		await browser.enter();
		await browser.wait(`${q(CARD)} !== null`);
		await still();
		const seen = `[...${q(CARD)}.querySelectorAll("svg")].filter((each) => each.checkVisibility()).length`;
		const dot = "[class*=_coding_inboxDot]";
		await browser.wait(`${q(dot)} !== null`);
		assert.equal(
			await browser.evaluate(css(dot, "background-color")),
			rgb(COLORS.ram4.accent![1]),
			"it waits: the accent",
		);
		assert.equal(await browser.evaluate(seen), 0, "no icon");
		assert.ok(await browser.evaluate(`${q(`${CARD} button`)}.checkVisibility()`));
		await browser.screenshot(join(SHOTS, "permiso-dark.png"));
	} finally {
		await page.close(context);
	}
});
