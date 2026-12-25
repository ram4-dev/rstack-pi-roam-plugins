// Beside the Working sessions plugin: a captain's sessions at work show in its own section, never in Working; folded, only the one
// the main area shows.
import assert from "node:assert/strict";
import { homedir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal, sessionOf } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	ids,
	openPage,
	owner,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { Captain } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const WORKING = process.env.WORKING_SESSIONS ?? join(homedir(), "Projects/pi-working-sessions");
const TOOLS = "tools.ram4__captains__logbook__";

it("keeps a captain's sessions out of Working", { skip: BROWSER_SKIP }, async () => {
	const page = await openPage(
		{ plugins: [ROOT, WORKING, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP, colorScheme: "dark" },
		context,
	);
	const { browser, server } = page;
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => server.host.root(fn, context);
	try {
		const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
		// The captain starts a crew session, then every session works for a while.
		const slow = callAnswer("bash", { command: "sleep 45" });
		const provider = await testModelProvider(
			server,
			{
				workspace: pi,
				by: page.as,
				script: [
					callAnswer("codemode", { code: `return await ${TOOLS}start({ name: "Crew one", brief: "Work." });` }),
					slow,
				],
			},
			context,
		);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const by = { kind: "person", person: page.as.person } as const;
		await asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			await makeWorkspace(
				things,
				Captain,
				{ workspace: pi, name: "Mobile", input: { mission: "Work.", model }, by },
				ctx,
			);
			const { workspace } = await makeWorkspace(
				things,
				SessionWorkspace,
				{ workspace: pi, name: "Plain one", input: { model }, by },
				ctx,
			);
			await (await ctx.get(SessionControl, { session: sessionOf(workspace) })).send(
				{
					text: "Work.",
					author: { kind: "plugin", plugin: "ram4.captains" as never, name: "Test" },
					requestId: "1",
				},
				ctx,
			);
		});
		await page.open(`/w/${pi}?app=${CodingApp}`);
		const text = (selector: string) => `(document.querySelector(${JSON.stringify(selector)})?.innerText ?? "")`;
		await browser.wait(`${text("[data-working-sessions]")}.includes("Plain one")`);
		// Folded, the crew at work is hidden; open, it shows.
		const crew = "[data-captain-crew]";
		const fold = "[data-captains] [data-coding-fold]";
		const folded = `document.querySelector(${JSON.stringify(fold)}).getAttribute("aria-expanded") === "false"`;
		await browser.wait(`document.querySelector('[data-captains] [data-session-mark="working"]') !== null`);
		assert.equal(await browser.evaluate(folded), true);
		assert.equal(await browser.evaluate(`document.querySelector("${crew}")`), null);
		await browser.click(fold);
		await browser.wait(`${text("[data-captains]")}.includes("Crew one")`);
		// The captain's own session at work: its row's mark.
		await browser.wait(`document.querySelectorAll('[data-captains] [data-session-mark="working"]').length === 1`);
		// Its crew's says it by its sheep.
		await browser.wait(`document.querySelector('${crew}[data-captain-sheep="clasica"]') !== null`);
		const working = await browser.evaluate<string>(text("[data-working-sessions]"));
		assert.ok(!working.includes("Crew one") && !working.includes("Mobile"), working);
		assert.match(await browser.evaluate<string>(text("[data-working-sessions-heading]")), /^1/);
		await browser.screenshot(join(SHOTS, "captains-working.png"));
		// Folded with the crew session selected, it stays; with another one selected, it goes.
		await browser.click(`${crew} [data-coding-row]`);
		await browser.wait(`document.querySelector('${crew} [aria-current]') !== null`);
		await browser.click(fold);
		await browser.wait(folded);
		assert.equal(await browser.evaluate(`document.querySelectorAll("${crew}").length`), 1);
		await browser.screenshot(join(SHOTS, "captains-folded-selected.png"));
		await browser.click("[data-working-sessions] [data-coding-row]");
		await browser.wait(`document.querySelector("${crew}") === null`);
		await browser.screenshot(join(SHOTS, "captains-folded.png"));
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});
