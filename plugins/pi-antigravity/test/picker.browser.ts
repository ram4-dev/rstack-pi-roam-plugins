// The card in a real browser, over a real Pi: its look, a pick, and an access mode that reaches the session's agents.
// PI_ROAM_SHOTS: where the pictures go. Run with PI_ROAM_BROWSER_TESTS=1 (needs a Chromium).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP, callAnswer, DESKTOP, ids, openPage, owner, PHONE, SHOTS, TEST_MODEL_PROVIDER, testModelProvider, type Viewport,
} from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const LOOK = process.env.PICKER_LOOK === "1" ? [fileURLToPath(new URL("../../pi-ram4-look/", import.meta.url))] : [];
const TRIGGER = "[data-providers-model-trigger]";
const CARD = "[data-providers-models]";
const model = (id: string, name: string) => ({ id, name, reasoning: true, contextWindow: 200000, maxTokens: 8000 });
const MODELS = {
	providers: {
		anthropic: { apiKey: "none" },
		openai: { apiKey: "none" },
		nan: {
			baseUrl: "http://localhost:9/v1", api: "openai-completions", apiKey: "none",
			models: [model("kimi-k3", "Kimi K3"), model("kimi-k3-fast", "Kimi K3 Fast"), model("glm5.4", "GLM 5.4")],
		},
	},
};

async function start(viewport: Viewport, script: (folder: string) => string[] = () => ["ok"]) {
	await mkdir(SHOTS, { recursive: true });
	const page = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER, ...LOOK], as: owner, viewport }, context);
	await writeFile(join(page.server.dataDir, "models.json"), JSON.stringify(MODELS));
	const pi = await page.server.host.root(
		async (ctx: Ctx<PiRoamPrincipal>) => (await ctx.get(Things, {})).pi({}, ctx),
		context,
	);
	const provider = await testModelProvider(page.server, { workspace: pi, by: page.as, script: script(page.server.dataDir) }, context);
	const session = await page.server.host.root(async (ctx: Ctx<PiRoamPrincipal>) => {
		const things = await ctx.get(Things, {});
		const input = { model: { provider, model: ids.model("faux-thinking"), thinking: "medium" } };
		const by = { kind: "person", person: page.as.person } as const;
		return (
			await makeWorkspace(things, SessionWorkspace, { workspace: pi, name: "Selector", input, by } as never, ctx)
		).workspace;
	}, context);
	const shot = async (name: string) => {
		await new Promise((done) => setTimeout(done, 500));
		await page.browser.screenshot(join(SHOTS, `${name}.png`));
	};
	return { ...page, session, shot };
}

for (const [name, viewport] of [["escritorio", DESKTOP], ["celular", PHONE]] as const)
	it(`${name}: the card, a pick and its level`, { skip: BROWSER_SKIP }, async () => {
		const page = await start(viewport);
		const { browser, shot, session } = page;
		try {
			await browser.colorScheme("dark");
			await page.open(`/at/w/${session}?app=${CodingApp}`);
			await browser.wait(`document.querySelector("${TRIGGER}") !== null`);
			await browser.wait(`document.querySelector("[data-access=full]") !== null`);
			await shot(`${name}-1-cerrado`);
			await browser.click(TRIGGER);
			await browser.wait(`document.querySelectorAll("[data-providers-stop]").length >= 8`);
			await shot(`${name}-2-tarjeta`);
			await browser.evaluate(`document.querySelector("[title=nan]").click()`);
			await browser.wait(`document.querySelectorAll("[data-providers-model]").length === 2`);
			assert.deepEqual(
				await browser.evaluate(
					`[...document.querySelectorAll("[data-providers-model]")].map((row) => row.querySelector("[data-model-maker] svg").dataset.providerMark)`,
				),
				["moonshotai", "zai"],
			);
			await browser.click("[data-providers-model='kimi-k3']");
			await browser.wait(`document.querySelector("[data-speed=standard]") !== null`);
			assert.ok(await browser.evaluate(`document.querySelector("${CARD}") !== null`), "a press leaves the card open");
			await browser.click("[data-providers-level=high]");
			await browser.wait(`document.querySelector("${TRIGGER}").textContent.includes("High")`);
			await browser.click("[data-speed] button:last-child");
			await browser.wait(`document.querySelector("${TRIGGER}").textContent.includes("Kimi K3 Fast")`);
			await browser.wait(`document.querySelector("[data-speed=fast]") !== null`);
			await shot(`${name}-3-elegido`);
			await browser.evaluate(`document.querySelector("[title*=Anthropic]").click()`);
			await shot(`${name}-4-anthropic`);
			if (viewport === DESKTOP) {
				await browser.type("[data-providers-search]", "glm");
				// A harness this machine has may offer others that fit less.
				await browser.wait(`document.querySelector("[data-providers-model]")?.dataset.providersModel === "glm5.4"`);
				await shot(`${name}-5-busqueda`);
				await browser.enter();
				await browser.wait(`document.querySelector("${CARD}") === null`);
				await browser.wait(`document.activeElement?.closest("[data-composer-field]") !== null`);
				await browser.wait(`document.querySelector("${TRIGGER}").textContent.includes("GLM 5.4")`);
			}
		} finally {
			await page.close(context);
		}
	});

it("an access mode is the session's own switches, and full gives them back", { skip: BROWSER_SKIP }, async () => {
	const touch = (folder: string) => callAnswer("bash", { command: `touch ${join(folder, "tocado")}` });
	const page = await start(DESKTOP, (folder) => [touch(folder), "primera", touch(folder), "segunda"]);
	const { browser, shot, session } = page;
	const touched = () => existsSync(join(page.server.dataDir, "tocado"));
	const ask = async (answer: string) => {
		await browser.escape();
		await browser.wait(`document.querySelector("[data-access-card]") === null`);
		await browser.type("[data-composer-field] [contenteditable]", "tocalo");
		await browser.enter();
		await browser.wait(`document.querySelector("[data-pane=transcript]")?.textContent.includes("${answer}")`);
	};
	try {
		await browser.colorScheme("dark");
		await page.open(`/at/w/${session}?app=${CodingApp}`);
		await browser.wait(`document.querySelector("[data-access=full]") !== null`);
		await browser.click("[data-access=full]");
		await browser.wait(`document.querySelector("[data-access-card]") !== null`);
		await shot("acceso-1");
		await browser.click("[data-access-mode=read]");
		await browser.wait(`document.querySelector("[data-access=read]") !== null`);
		await shot("acceso-2-lectura");
		await ask("primera");
		assert.equal(touched(), false, "read only: the agent's command never ran");
		await browser.click("[data-access=read]");
		await browser.wait(`document.querySelector("[data-access-card]") !== null`);
		await browser.click("[data-access-mode=edit]");
		await browser.wait(`document.querySelector("[data-access=edit]") !== null`);
		await browser.click("[data-access-mode=full]");
		await browser.wait(`document.querySelector("[data-access=full]") !== null`);
		await ask("segunda");
		assert.equal(touched(), true, "full access: it runs again");
		await page.open(`/?app=${CodingApp}`);
		await browser.wait(`document.querySelector("[data-access]") !== null`);
		await browser.click(TRIGGER);
		await browser.wait(`document.querySelector("${CARD}") !== null`);
		await shot("inicio-tarjeta");
	} finally {
		await page.close(context);
	}
});
