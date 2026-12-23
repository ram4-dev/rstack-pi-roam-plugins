// The button on what is open beside a chat, in a real browser: a widget, the files, a pull request, in a session and in
// a captain. Run: npm run test:browser (needs a Chromium). CAPTAINS and GITHUB_PRS name those plugins' folders.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { WidgetKind } from "@earendil-works/pi-roam/v1/html-widgets";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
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

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const { CAPTAINS, GITHUB_PRS } = process.env;
const BUTTON = "[data-side-full-button]";
const HTML = `<!doctype html><title>Widget</title><h1>A widget</h1><p>${"Words. ".repeat(80)}</p>`;

async function start(viewport: Viewport, plugins: readonly string[] = []) {
	await mkdir(SHOTS, { recursive: true });
	const page = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER, ...plugins], as: owner, viewport }, context);
	const { browser } = page;
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => page.server.host.root(fn, context);
	const by = { kind: "person", person: page.as.person } as const;
	const model = async (pi: WorkspaceId) => {
		const provider = await testModelProvider(
			page.server,
			{ workspace: pi, by: page.as, script: ["Hello."] },
			context,
		);
		return { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	};
	return {
		...page,
		shot: (name: string) => browser.screenshot(join(SHOTS, `${name}.png`)),
		/** A session, or with `Captain` a captain. */
		place: (Captain?: typeof SessionWorkspace) =>
			asServer(async (ctx) => {
				const things = await ctx.get(Things, {});
				const pi = await things.pi({}, ctx);
				const input = Captain === undefined ? { model: await model(pi) } : { mission: "", model: await model(pi) };
				const args = { workspace: pi, name: "Work", input, by };
				return (await makeWorkspace(things, Captain ?? SessionWorkspace, args as never, ctx)).workspace;
			}),
		widget: (workspace: WorkspaceId) =>
			asServer(async (ctx) => {
				const things = await ctx.get(Things, {});
				await makeThing(things, WidgetKind, { workspace, name: "Drawings", input: { html: HTML }, by }, ctx);
			}),
		/** Opens from the "+" the entry or thing whose item says `label`. */
		async add(label: string) {
			await browser.click("[data-coding-add]");
			const item = `[...document.querySelectorAll("[data-coding-add-menu] [role=menuitem]")].find((each) => each.innerText.includes(${JSON.stringify(label)}))`;
			await browser.wait(`${item} !== undefined`);
			await browser.evaluate(`${item}.click()`);
			await browser.wait(`document.querySelector("[data-coding-add-menu]") === null`);
		},
		is: (state: "on" | "off") =>
			browser.wait(
				`document.querySelector(${JSON.stringify(BUTTON)})?.dataset.sideFullButton === "${state}" && document.querySelector("[data-pane-tabs]") !== null`,
			),
		/** Full screen has its step in the history, which waits for the one before to be over. */
		stepped: () => browser.wait("history.state?.roamSheet !== undefined"),
		/** What the pane beside the chat measures. */
		pane: () =>
			browser.evaluate<{ x: number; width: number }>(`(() => {
				const body = document.querySelector(${JSON.stringify(BUTTON)}).closest("[data-pane-group]").querySelector("[data-pane-body]");
				const { x, width } = body.getBoundingClientRect();
				return { x, width };
			})()`),
	};
}
const FIELD = "[data-composer-field] [contenteditable]";
const draft = `document.querySelector("${FIELD}").innerText`;

it("a session: the whole screen and back, nothing drawn again", { skip: BROWSER_SKIP }, async () => {
	const page = await start(DESKTOP);
	const { browser, is, pane, shot } = page;
	try {
		const session = await page.place();
		await page.widget(session);
		await page.open(`/at/w/${session}?app=${CodingApp}`);
		await browser.wait(`document.querySelector("${FIELD}") !== null`);
		assert.equal(await browser.evaluate(`document.querySelector("${BUTTON}")`), null, "the chat alone has none");
		await browser.type(FIELD, "Half a thought");
		await page.add("Drawings");
		await is("off");
		await browser.wait(`document.querySelector("[data-coding-area] iframe") !== null`);
		// The very frame: moved in the page or loaded again, it would be another document.
		await browser.evaluate(`(() => {
			const frame = document.querySelector("[data-coding-area] iframe");
			window.kept = { frame, loads: 0 };
			frame.addEventListener("load", () => window.kept.loads++);
		})()`);
		await new Promise((done) => setTimeout(done, 1500));
		const loads = await browser.evaluate<number>(`window.kept.loads`);
		const beside = await pane();
		await shot("costado-widget");

		await browser.click(BUTTON);
		await is("on");
		const full = await pane();
		assert.ok(full.width > beside.width * 2, `${beside.width} → ${full.width}`);
		assert.equal(await browser.evaluate(`document.querySelector("${FIELD}").checkVisibility()`), false);
		await shot("completa-widget");
		await browser.click(BUTTON);
		await is("off");
		assert.deepEqual(await pane(), beside);
		assert.equal(await browser.evaluate(draft), "Half a thought");

		// Escape and Back, both to the same place.
		for (const leave of [() => browser.escape(), () => browser.back()]) {
			await browser.wait("history.state?.roamSheet === undefined");
			const at = await browser.evaluate<string>("location.href");
			await browser.click(BUTTON);
			await is("on");
			await page.stepped();
			await leave();
			await is("off");
			assert.equal(await browser.evaluate("location.href"), at);
			assert.equal(await browser.evaluate(draft), "Half a thought");
		}
		assert.ok(await browser.evaluate(`document.querySelector("[data-coding-area] iframe") === window.kept.frame`));
		assert.equal(await browser.evaluate("window.kept.loads"), loads, "the widget was not loaded again");

		// Another view, in the same place; moving in it stays in full; a reload keeps it.
		await page.add("Files");
		await browser.wait(`document.querySelector("[data-pane-body][data-pane*='files']") !== null`);
		await browser.click(BUTTON);
		await is("on");
		await shot("completa-archivos");
		await browser.reload();
		await is("on");
		assert.ok((await pane()).width > beside.width * 2);
		await browser.escape();
		await is("off");
		// The chat focused: the button is its pane's, not the chat's.
		await browser.click(FIELD);
		await browser.click(BUTTON);
		await is("on");
		assert.equal(await browser.evaluate(`document.querySelector("${FIELD}").checkVisibility()`), false);
		await page.stepped();
		await browser.back();
		await is("off");
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});

it("on a phone, where a view has the screen already, there is none", { skip: BROWSER_SKIP }, async () => {
	const page = await start(PHONE);
	const { browser } = page;
	try {
		const session = await page.place();
		await page.open(`/at/w/${session}?app=${CodingApp}`);
		await browser.wait(`document.querySelector("${FIELD}") !== null`);
		assert.equal(await browser.evaluate(`document.querySelector("${BUTTON}")`), null);
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});

const NO_CAPTAINS = BROWSER_SKIP || (CAPTAINS === undefined && "CAPTAINS names no folder");
it("in a captain it covers its panel too, as an issue does", { skip: NO_CAPTAINS }, async () => {
	const page = await start(DESKTOP, [CAPTAINS!, ...(GITHUB_PRS === undefined ? [] : [GITHUB_PRS])]);
	const { browser, is, pane, shot } = page;
	try {
		const { Captain } = await import(pathToFileURL(`${CAPTAINS}/contract.ts`).href);
		const home = await page.place(Captain);
		await page.open(`/at/w/${home}?app=${CodingApp}`);
		await browser.wait(`document.querySelector("[data-captain-screen] ${FIELD}") !== null`);
		await browser.type(FIELD, "Half a thought");
		await page.add("Files");
		await is("off");
		await shot("captain-costado");
		const seen = `document.querySelector("[data-captain-crew], [data-captain-logbook]").checkVisibility({ visibilityProperty: true })`;
		const columns = await browser.box("[data-captain-screen]");
		for (const leave of [() => browser.click(BUTTON), () => browser.escape(), () => browser.back()]) {
			await browser.click(BUTTON);
			await is("on");
			const { x, width } = await pane();
			assert.ok(Math.abs(x - columns.x) <= 1 && Math.abs(width - columns.width) <= 1, `${x} ${width}`);
			assert.equal(await browser.evaluate(seen), false, "what it covers is out of reach");
			await browser.settled("[data-pane-group][data-zoomed] [data-pane-body]");
			await shot("captain-completa");
			await page.stepped();
			await leave();
			await is("off");
			assert.equal(await browser.evaluate(seen), true);
			assert.ok(
				await browser.evaluate(`location.pathname.endsWith(${JSON.stringify(home)})`),
				"still the captain's",
			);
		}
		assert.equal(await browser.evaluate(draft), "Half a thought");
		// The panel put away and back while it is covered, and a reload in full.
		await browser.click(BUTTON);
		await is("on");
		await browser.click("[data-captain-plan]");
		await browser.wait(`document.querySelector("[data-captain-side]") === null`);
		await browser.click("[data-captain-plan]");
		await browser.wait(`document.querySelector("[data-captain-side='shown']") !== null`);
		assert.equal(await browser.evaluate(seen), false);
		await browser.reload();
		await is("on");
		await browser.wait(`document.querySelector("[data-side-full]") !== null`);
		await browser.escape();
		await is("off");
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});

const NO_PRS = BROWSER_SKIP || (GITHUB_PRS === undefined && "GITHUB_PRS names no folder");
it("a plugin with a button of its own shows one, and a terminal goes on", { skip: NO_PRS }, async () => {
	const page = await start(DESKTOP, [GITHUB_PRS!]);
	const { browser, is, shot } = page;
	try {
		const session = await page.place();
		await page.open(`/at/w/${session}?app=${CodingApp}`);
		await browser.wait(`document.querySelector("${FIELD}") !== null`);
		await page.add("GitHub PRs");
		await browser.wait(`document.querySelector("[data-pr-start] input") !== null`);
		await is("off");
		const buttons = `[...document.querySelectorAll("${BUTTON}, [data-pr-full]")].filter((each) => each.checkVisibility()).length`;
		assert.equal(await browser.evaluate(buttons), 1);
		await browser.type("[data-pr-start] input", "octocat/exa");
		await browser.click(BUTTON);
		await is("on");
		assert.equal(await browser.evaluate(buttons), 1);
		assert.equal(await browser.evaluate(`document.querySelector("[data-pr-start] input").value`), "octocat/exa");
		await shot("completa-prs");
		await browser.escape();
		await is("off");
		assert.equal(await browser.evaluate(`document.querySelector("[data-pr-start] input").value`), "octocat/exa");

		await page.add("Terminal");
		const fresh = `[...document.querySelectorAll("[data-pane-body] button")].find((each) => each.innerText.includes("New terminal"))`;
		await browser.wait(`${fresh} !== undefined`);
		await browser.evaluate(`${fresh}.click()`);
		await browser.wait(`document.querySelector("[data-terminal] textarea") !== null`);
		await browser.evaluate(`void (window.kept = document.querySelector("[data-terminal]"))`);
		const button = `document.querySelector("[data-terminal]").closest("[data-pane-group]").querySelector("${BUTTON}")`;
		await browser.wait(`${button} !== null`);
		await browser.evaluate(`${button}.click()`);
		await browser.wait(`${button}.dataset.sideFullButton === "on"`);
		await page.stepped();
		await shot("completa-terminal");
		await browser.evaluate(`document.querySelector("[data-terminal] textarea").focus()`);
		await browser.escape();
		await new Promise((done) => setTimeout(done, 300));
		assert.equal(await browser.evaluate(`${button}.dataset.sideFullButton`), "on", "Escape is the program's");
		await browser.back();
		await browser.wait(`${button}.dataset.sideFullButton === "off"`);
		assert.ok(await browser.evaluate(`document.querySelector("[data-terminal]") === window.kept`));
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});
