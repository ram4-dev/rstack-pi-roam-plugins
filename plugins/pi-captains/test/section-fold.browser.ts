// The section's title folds and unfolds it.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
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

it("folds and unfolds the section from its title, and keeps it over a reload", { skip: BROWSER_SKIP }, async () => {
	const page = await openPage(
		{ plugins: [ROOT, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP, colorScheme: "dark" },
		context,
	);
	const { browser, server } = page;
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => server.host.root(fn, context);
	try {
		const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
		const provider = await testModelProvider(server, { workspace: pi, by: page.as, script: [] }, context);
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
		});
		await page.open(`/w/${pi}?app=${CodingApp}`);
		await browser.wait(`document.querySelector("[data-captain]") !== null`);
		// The section folded by its title: no captain shows, not even in the tree, and a reload keeps it.
		const title = "[data-captains-fold]";
		const captain = `document.querySelector("[data-captains] [data-captain]")`;
		const away = `document.querySelector("${title}")?.getAttribute("aria-expanded") === "false" && ${captain} === null`;
		await browser.click(title);
		await browser.wait(away);
		const places = `[...document.querySelectorAll("[data-coding-places] [data-captain-icon]")]`;
		const inTree = `${places}.some((icon) => icon.checkVisibility())`;
		assert.equal(await browser.evaluate(inTree), false);
		await browser.reload();
		await browser.wait(away);
		assert.equal(await browser.evaluate(inTree), false);
		await browser.screenshot(join(SHOTS, "captains-section-folded.png"));
		await browser.click(title);
		await browser.wait(`${captain} !== null`);
		await browser.screenshot(join(SHOTS, "captains-section-open.png"));
		// In a captain it folds too.
		await browser.click("[data-captain] [data-coding-row]");
		await browser.wait(`document.querySelector("[data-captain] [aria-current]") !== null`);
		await browser.click(title);
		await browser.wait(away);
		assert.equal(await browser.evaluate(inTree), false);
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});
