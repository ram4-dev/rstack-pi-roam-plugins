// The bar and its panel in a real browser. PI_ROAM_SHOTS: where the pictures go. LIMITS_WITH: other plugins beside.
import assert from "node:assert/strict";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type SessionId, type Static } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { MyPreferences, type PreferenceKey } from "@earendil-works/pi-roam/v1/preferences";
import {
	BROWSER_SKIP,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	person,
	SHOTS,
	type TestServer,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { Store } from "../store.ts";
import { HOME } from "./apart.ts";
import { answering, asServer, CLAUDE_TOKEN, CLAUDE_USAGE, makeSession, piOf, ROOT, signedIn, signIn } from "./world.ts";

const HARNESSES = fileURLToPath(new URL("../../pi-antigravity/", import.meta.url));
const LOOK = fileURLToPath(new URL("../../pi-ram4-look/", import.meta.url));
const HOUR = 3_600_000;
const BAR = "[data-title-bar] [data-limits-bar]";
const PANEL = "[data-limits-panel]";
/** Where Pi puts a session's tabs: `up` in the title bar's row, or `down` in one of their own. */
const ROW = `document.querySelector("[data-title-row]").dataset.titleRow`;
const NAMES = ["Rediseño del checkout", "Migración a Postgres", "Bug del login", "Informe semanal"];

/** A Pi with six providers, Codex and Claude Code signed in on its machine, and a month of use. */
async function start(viewport: Viewport, percent = 42, language = "en") {
	await mkdir(SHOTS, { recursive: true });
	const at = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
	const net = answering({
		[CLAUDE_TOKEN]: signedIn,
		[CLAUDE_USAGE]: () => ({
			body: {
				limits: [
					{ kind: "session", group: "session", percent, resets_at: at(2.4) },
					{ kind: "weekly_all", group: "weekly", percent: 18, resets_at: at(76) },
					{
						kind: "weekly_scoped",
						group: "weekly",
						percent: 31,
						resets_at: at(76),
						scope: { model: { display_name: "Opus" } },
					},
				],
			},
		}),
	});
	const codex = JSON.stringify({
		id: 2,
		result: {
			rateLimits: {
				primary: { usedPercent: 88, windowDurationMins: 300, resetsAt: Math.round(Date.now() / 1000) + 4000 },
				secondary: {
					usedPercent: 64,
					windowDurationMins: 10080,
					resetsAt: Math.round(Date.now() / 1000) + 250_000,
				},
			},
		},
	});
	const bin = join(HOME, ".local/bin");
	await mkdir(bin, { recursive: true });
	await writeFile(join(bin, "codex"), `#!/bin/sh\necho '${codex}'\n`);
	await chmod(join(bin, "codex"), 0o755);
	const page = await openPage({ plugins: [ROOT, HARNESSES, LOOK], as: owner, viewport, colorScheme: "dark" }, context);
	const { server: t, browser } = page;
	const key = "pi.chrome.language" as Static<typeof PreferenceKey>;
	await t.host.root(
		async (ctx) => (await ctx.get(MyPreferences, { key })).set({ version: 1, value: language }, ctx),
		context,
		{ principal: page.as },
	);
	const pi = await piOf(t);
	await signIn(t, page.as, pi, "anthropic", { method: "oauth", name: "Anthropic", answers: ["code"] });
	await signIn(t, page.as, pi, "openai", { method: "api_key", name: "OpenAI", answers: ["sk-test"] });
	const sessions: SessionId[] = [];
	for (const name of NAMES) sessions.push(await makeSession(t, page.as, pi, name));
	await asServer(t, async (ctx) => {
		const store = await ctx.get(Store, {});
		const now = Date.now();
		for (const [i, session] of sessions.entries()) {
			const sum = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 };
			for (let back = 29 * 24; back >= 0; back -= 5 + i) {
				const some = 1 + ((back * 7 + i * 3) % 11);
				sum.input += some * 4_000;
				sum.output += some * 1_500;
				sum.cacheRead += some * 21_000;
				sum.cacheWrite += some * 900;
				sum.cost += some * 0.06;
				const provider = i === 3 ? "codex" : i === 2 ? "openai" : "anthropic";
				const model =
					i === 3 ? "gpt-6.3-astra" : i === 2 ? "gpt-6-luna" : i === 1 ? "claude-sonnet-5-5" : "claude-opus-5-5";
				const spent = [{ provider, model, ...sum, cost: i === 3 ? 0 : sum.cost }];
				await store.tell({ session, madeAt: now, now: now - back * HOUR, spent }, ctx);
			}
		}
	});
	return {
		...{ page, browser, t, net, session: sessions[0]! },
		shot: (name: string) => browser.screenshot(join(SHOTS, `${name}.png`)),
		close: async () => {
			net.stop();
			await page.close(context);
		},
	};
}
const text = (selector: string) => `(document.querySelector(${JSON.stringify(selector)})?.textContent ?? "")`;
const count = (selector: string) => `document.querySelectorAll(${JSON.stringify(selector)}).length`;
const settle = () => new Promise((done) => setTimeout(done, 900));

it("a desktop: one line that leaves the page alone, and what it opens", { skip: BROWSER_SKIP }, async () => {
	const { page, browser, shot, session, close } = await start({ ...DESKTOP, width: 1440 });
	try {
		await page.open(`/at/w/${session}?app=${CodingApp}`);
		await browser.wait(`${text(BAR)}.includes("42%")`);
		await browser.wait(`${text(BAR)}.includes("88%")`);
		await browser.wait(`document.querySelector("${BAR}").ariaLabel.includes("OpenAI: no limit told")`);
		assert.equal(await browser.evaluate(`document.querySelector("${BAR}").dataset.limitsBar`), "near");
		const box = await browser.evaluate<{ top: number; height: number; width: number; lines: boolean }>(`(() => {
			const bar = document.querySelector("${BAR}");
			const { top, height, width } = bar.getBoundingClientRect();
			return { top, height, width, lines: bar.scrollHeight > bar.clientHeight + 2 || bar.scrollWidth > bar.clientWidth + 2 };
		})()`);
		assert.ok(box.height <= 40 && box.top >= 0 && box.width < 640 && !box.lines, JSON.stringify(box));
		const label = await browser.evaluate<string>(`document.querySelector("${BAR}").ariaLabel`);
		assert.match(label, /Anthropic: 5 h: 42% used, weekly: 18% used/);
		await settle();
		await shot("escritorio-plegado");
		await browser.evaluate(`document.querySelector("${BAR}").focus()`);
		await browser.enter();
		await browser.wait(`${count(`${PANEL} [data-limits-total]`)} === 4`);
		assert.match(await browser.evaluate<string>(text(PANEL)), /API key has limits by the minute/);
		assert.equal(await browser.evaluate(count(`${PANEL} [role=progressbar]`)), 5);
		assert.equal(
			await browser.evaluate(
				`[...document.querySelectorAll("${PANEL} *")].filter((each) => getComputedStyle(each).borderTopLeftRadius !== "0px").map((each) => each.outerHTML.slice(0, 80)).join()`,
			),
			"",
			"every corner is square",
		);
		await settle();
		await shot("escritorio-desplegado");
		await browser.evaluate(
			`[...document.querySelectorAll("${PANEL} button")].find((each) => each.textContent === "7 days").click()`,
		);
		await browser.wait(`${count(`${PANEL} [data-limits-chart] [title]`)} === 7`);
		await browser.evaluate(
			`document.querySelector("${PANEL} [data-limits-chart]").scrollIntoView({ block: "center" })`,
		);
		await settle();
		await shot("escritorio-consumo");
		// Hiding one takes it from the bar, and only from it.
		await browser.evaluate(
			`document.querySelector("${PANEL} [data-limits-provider='pi.providers.openai'] [role=switch]").click()`,
		);
		await browser.wait(`!document.querySelector("${BAR}").ariaLabel.includes("OpenAI:")`);
		await browser.back();
		await browser.wait(`${count(PANEL)} === 0`);
		assert.equal(await browser.evaluate(count(BAR)), 1);
		// With something open beside the chat, both halves' tabs keep their row: the bar says less instead.
		assert.equal(await browser.evaluate(ROW), "up");
		await browser.evaluate(`document.querySelector("[data-pane-tabs] [aria-haspopup=menu]").click()`);
		await browser.wait(`document.querySelector("[data-coding-add-item='pi.files.pane']") !== null`);
		await browser.evaluate(`document.querySelector("[data-coding-add-item='pi.files.pane']").click()`);
		await browser.wait(`${count("[data-title-row] [data-top-band][data-pane-tabs]")} === 2`);
		await settle();
		await shot("escritorio-dividido");
		assert.equal(await browser.evaluate(ROW), "up");
	} finally {
		await close();
	}
});

it("in Spanish, light and dark, with little room for it", { skip: BROWSER_SKIP }, async () => {
	const { page, browser, shot, session, close } = await start({ ...DESKTOP, width: 1024 }, 42, "es");
	try {
		await page.open(`/at/w/${session}?app=${CodingApp}`);
		await browser.wait(`${text(BAR)}.includes("42%")`);
		await browser.wait(`document.querySelector("${BAR}").ariaLabel.includes("OpenAI: no informa límite")`);
		assert.match(await browser.evaluate<string>(`document.querySelector("${BAR}").ariaLabel`), /semanal: 64% usado/);
		await settle();
		await shot("es-1024-plegado");
		assert.equal(await browser.evaluate(ROW), "up", "the tabs keep their row");
		await browser.evaluate(`document.querySelector("${BAR}").click()`);
		await browser.wait(`${count(`${PANEL} [data-limits-total]`)} === 4`);
		await settle();
		await shot("es-desplegado");
		await browser.colorScheme("light");
		await settle();
		await shot("es-desplegado-claro");
		await browser.evaluate(
			`[...document.querySelectorAll("${PANEL} button")].find((each) => each.textContent === "30 días").click()`,
		);
		await browser.wait(`${count(`${PANEL} [data-limits-chart] [title]`)} === 30`);
		await browser.evaluate(
			`document.querySelector("${PANEL} [data-limits-chart]").scrollIntoView({ block: "start" })`,
		);
		await settle();
		await shot("es-consumo-claro");
	} finally {
		await close();
	}
});

it("a guest who is let in nowhere sees no bar", { skip: BROWSER_SKIP }, async () => {
	const guest = (server: TestServer) => person(server, { name: "Ana" }, context);
	const page = await openPage({ plugins: [ROOT], as: guest, viewport: DESKTOP }, context);
	try {
		await page.open(`/?app=${CodingApp}`);
		await page.browser.wait(`document.querySelector("[data-title-bar]") !== null`);
		await settle();
		assert.equal(await page.browser.evaluate(count(BAR)), 0);
	} finally {
		await page.close(context);
	}
});

it("a phone: one provider in the bar, the rest a tap away", { skip: BROWSER_SKIP }, async () => {
	const { page, browser, shot, session, close } = await start(PHONE, 97);
	try {
		await page.open(`/at/w/${session}?app=${CodingApp}`);
		await browser.wait(`${text(BAR)}.includes("97%")`);
		assert.equal(await browser.evaluate(`document.querySelector("${BAR}").dataset.limitsBar`), "reached");
		assert.ok(
			(await browser.evaluate<number>(`document.querySelector("${BAR}").getBoundingClientRect().width`)) < 150,
		);
		await settle();
		await shot("celular-plegado");
		await browser.evaluate(`document.querySelector("${BAR}").click()`);
		await browser.wait(`${count(`${PANEL} [data-limits-total]`)} === 4`);
		assert.ok(await browser.evaluate(`document.documentElement.scrollWidth <= innerWidth`));
		await settle();
		await shot("celular-desplegado");
		await browser.evaluate(
			`document.querySelector("${PANEL} [data-limits-chart]").scrollIntoView({ block: "center" })`,
		);
		await settle();
		await shot("celular-consumo");
	} finally {
		await close();
	}
});
