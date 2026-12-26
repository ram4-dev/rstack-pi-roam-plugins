// One account signed in on several machines, and the name of what shows, in a real browser with a collie on screen.
// PI_ROAM_SHOTS: where the pictures go. The collie is of the plugin beside this one, imported by path as its types need
// packages this plugin doesn't have.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, LocaleChoice, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	PHONE,
	SHOTS,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { box, claude, codex, MACHINES } from "./boxes.ts";
import {
	answering,
	CLAUDE_TOKEN,
	CLAUDE_USAGE,
	MAIL,
	makeSession,
	ORGANIZATION,
	piOf,
	ROOT,
	signedIn,
	signIn,
} from "./world.ts";

const at = (name: string) => fileURLToPath(new URL(`../../${name}`, import.meta.url));
const BAR = "[data-title-bar] [data-limits-bar]";
const PANEL = "[data-limits-panel]";
const TITLE = "[data-title-bar] [data-title-bar-title]";

/** A Pi whose person has one Claude and one ChatGPT account on three machines, another Claude on a fourth, and one off. */
async function start(viewport: Viewport) {
	const reset = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
	const net = answering({
		[CLAUDE_TOKEN]: signedIn,
		[CLAUDE_USAGE]: () => ({
			body: {
				limits: [
					{ kind: "session", group: "session", percent: 42, resets_at: reset(2.4) },
					{ kind: "weekly_all", group: "weekly", percent: 18, resets_at: reset(76) },
				],
			},
		}),
	});
	const { captainPage } = await import(at("pi-captains/test/issue-page.ts"));
	const beside = [ROOT, at("pi-antigravity"), MACHINES, at("pi-ram4-look"), at("pi-glass-look")];
	const page = (await captainPage(viewport, ["Listo."], {}, beside)) as OpenedPage & { home: WorkspaceId };
	const { server, browser } = page;
	await (await server.client(page.as, context)).root(
		async (ctx) => (await ctx.get(LocaleChoice, {})).choose("es", ctx),
		context,
	);
	const pi = await piOf(server);
	const mine = { mail: MAIL, of: ORGANIZATION, short: 42, week: 18 };
	const chat = { mail: MAIL, of: "workspace-1", short: 11, week: 64 };
	for (const name of ["taller", "servidor", "notebook"])
		await box(server, page.as, pi, name, (home) => {
			claude(home, mine);
			codex(home, chat);
		});
	await box(server, page.as, pi, "prestada", (home) => {
		claude(home, { ...mine, mail: "luz@example.com", short: 7, week: 3 });
		codex(home, { ...chat, mail: null });
	});
	await box(server, page.as, pi, "vieja", undefined, true);
	await signIn(server, page.as, pi, "anthropic", { method: "oauth", name: "Anthropic", answers: ["code"] });
	const session = await makeSession(server, page.as, pi, "Carrito nuevo");
	const width = (selector: string) =>
		browser.evaluate<number>(
			`document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect().width ?? -1`,
		);
	return {
		...{ page, browser, session, width },
		open: async (workspace: WorkspaceId) => {
			await page.open(`/at/w/${workspace}?app=${CodingApp}`);
			await browser.wait(`document.querySelector("[data-composer-field]") !== null`);
			await browser.wait(`document.querySelector("${BAR}") !== null`);
		},
		text: (selector: string) =>
			browser.evaluate<string>(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ""`),
		shot: (name: string) => browser.screenshot(join(SHOTS, `cuentas-${name}.png`)),
		close: async () => {
			net.stop();
			await page.close(context);
		},
	};
}
const settle = () => new Promise((done) => setTimeout(done, 900));

it("a desktop: a chip for each account, and the name once", { skip: BROWSER_SKIP }, async () => {
	const { page, browser, session, width, open, text, shot, close } = await start({ ...DESKTOP, width: 1440 });
	try {
		await open(page.home);
		const said = `document.querySelector("${BAR}").ariaLabel`;
		await browser.wait(
			`${said}.split(". ").length === 4 && ${said}.includes("Anthropic pe…: 5 h") && ${said}.includes("Codex: 5 h")`,
		);
		assert.match(
			await browser.evaluate<string>(said),
			/Anthropic pe…: 5 h: 42% usado.*Claude Code lu…: 5 h: 7% usado.*Codex: 5 h: 11% usado/,
		);
		assert.doesNotMatch(await text(BAR), /–/);
		const heading = `[...document.querySelectorAll("h1")].map((each) => each.textContent).join()`;
		const named = await browser.evaluate<string>("document.title");
		assert.equal(await width(TITLE), -1, "with the sidebar, Pi names nothing in the bar");
		await browser.click("[data-coding-rail-collapse]");
		await browser.wait(`document.querySelector("${TITLE}") !== null`);
		await settle();
		await shot("collie-escritorio");
		assert.ok((await width(TITLE)) <= 1, "the collie's header says it already");
		assert.ok((await width("[data-captain-screen] > header h2")) > 20);
		assert.equal(await browser.evaluate(heading), "Mobile", "and it is still the page's heading");
		assert.equal(await browser.evaluate("document.title"), named);

		await browser.evaluate(`document.querySelector("${BAR}").click()`);
		await browser.wait(`document.querySelectorAll("${PANEL} [data-limits-apart] li").length === 2`);
		const panel = await text(PANEL);
		assert.match(panel, /Anthropic pe….*?Con la sesión iniciada en: notebook, servidor, taller, Pi/);
		assert.match(panel, /prestada, Codex: sin sesión iniciada/);
		assert.match(panel, /vieja, Claude Code, Codex: no se llega/);
		assert.doesNotMatch(panel, /example\.com/);
		await settle();
		await shot("panel");
		await browser.evaluate(
			`[...document.querySelectorAll("${PANEL} [data-limits-provider]")].find((each) => each.textContent.includes("lu…")).querySelector("[role=switch]").click()`,
		);
		await browser.wait(`!${said}.includes("lu…")`);
		assert.match(await browser.evaluate<string>(said), /Anthropic/, "the other account stays");

		await open(session);
		await settle();
		assert.ok((await width(TITLE)) > 60, "nothing else says a session's name");
		await shot("sesion-escritorio");
	} finally {
		await close();
	}
});

it("a phone: the name stays where nothing else says it", { skip: BROWSER_SKIP }, async () => {
	const { page, session, width, open, text, shot, browser, close } = await start(PHONE);
	try {
		await open(page.home);
		await browser.wait(`document.querySelector("${BAR}").textContent.includes("64%")`);
		await settle();
		await shot("collie-celular");
		assert.equal(await width("[data-captain-screen] > header h2"), -1);
		assert.ok((await width(TITLE)) > 40);
		assert.match(await text(TITLE), /Mobile/);
		await open(session);
		await settle();
		await shot("sesion-celular");
		assert.ok((await width(TITLE)) > 40);
	} finally {
		await close();
	}
});
