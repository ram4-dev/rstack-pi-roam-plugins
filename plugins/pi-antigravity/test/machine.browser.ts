// The composer's foot in a real browser: everything on one line, and the machine chosen before the first message.
// PI_ROAM_SHOTS: where the pictures go. Run with PI_ROAM_BROWSER_TESTS=1 (needs a Chromium).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	LocaleChoice,
	type PiRoamPrincipal,
	ThingsList,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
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
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { ROOMY, shared, TestMachine } from "../../pi-balancer/test/machines/contract.ts";

const folder = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const PLUGINS = [folder("../"), folder("../../pi-ram4-look/"), folder("../../pi-balancer/test/machines/")];

async function start(viewport: Viewport) {
	await mkdir(SHOTS, { recursive: true });
	const page = await openPage({ plugins: [...PLUGINS, TEST_MODEL_PROVIDER], as: owner, viewport }, context);
	const root = <T>(run: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		page.server.host.root(run, context, {
			principal: { kind: "person", person: page.as.person, name: page.as.name },
		});
	shared.balancerTestMachines = { home: page.server.dataDir, how: new Map(), says: new Map(), asked: [] };
	await root(async (ctx) => (await ctx.get(LocaleChoice, {})).choose("es", ctx));
	const server = <T>(run: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => page.server.host.root(run, context);
	const pi = await server(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const provider = await testModelProvider(page.server, { workspace: pi, by: page.as, script: ["hola"] }, context);
	const by = { kind: "person", person: page.as.person } as const;
	const machine = await server(async (ctx) => {
		const things = await ctx.get(Things, {});
		return (await makeThing(things, TestMachine, { workspace: pi, name: "taller", input: {}, by }, ctx))
			.thing as string;
	});
	shared.balancerTestMachines.says.set(machine, { id: "taller", ...ROOMY });
	const model = { provider, model: ids.model("faux-thinking"), thinking: "medium" };
	const make = (kind: typeof SessionWorkspace | typeof Project, name: string, input: object) =>
		server(
			async (ctx) =>
				(await makeWorkspace(await ctx.get(Things, {}), kind, { workspace: pi, name, input, by } as never, ctx))
					.workspace,
		);
	const shot = async (name: string) => {
		await new Promise((done) => setTimeout(done, 500));
		await page.browser.screenshot(join(SHOTS, `${name}.png`));
	};
	const locationOf = (session: string) =>
		server(async (ctx) => {
			const workspace = session as WorkspaceId;
			const { list } = await ctx.get(ThingsList, { workspace, kind: AgentKind.name, from: "here" });
			const { rows } = await until(list, (all) => all.rows.length > 0, within("its agent", ctx));
			return (await ctx.get(AgentKind.contract, { workspace, thing: idOf(AgentKind, rows[0]!)! } as never)).location
				.value;
		});
	return { ...page, machine, model, make, shot, locationOf };
}

/** How far the middles of the foot's parts are from the model's, in pixels. */
const OFF = `(() => {
	const foot = document.querySelector("[data-composer-footer]");
	const middle = (each) => { const box = each.getBoundingClientRect(); return box.top + box.height / 2; };
	const model = middle(foot.querySelector("[data-providers-model-trigger]"));
	const parts = ["[data-access]", "[data-sessions-location]", "[data-start-machine]", "[data-composer-figures]"];
	return parts.flatMap((part) => [...foot.querySelectorAll(part)].map((each) => [part, middle(each) - model]));
})()`;

for (const [name, viewport] of [
	["escritorio", DESKTOP],
	["celular", PHONE],
] as const)
	it(`${name}: one line, and another machine before the first message`, { skip: BROWSER_SKIP }, async () => {
		const page = await start(viewport);
		const { browser, machine, shot } = page;
		const aligned = async (wanted: string[]) => {
			const off = (await browser.evaluate(OFF)) as [string, number][];
			assert.deepEqual(
				off.map(([part]) => part).filter((part) => wanted.includes(part)),
				wanted,
				JSON.stringify(off),
			);
			for (const [part, by] of off) assert.ok(Math.abs(by) <= 1, `${part} is ${by}px off the model's line`);
		};
		try {
			await browser.colorScheme("dark");
			const session = await page.make(SessionWorkspace, "Alineado", { model: page.model });
			await page.open(`/at/w/${session}?app=${CodingApp}`);
			await browser.wait(`document.querySelector("[data-access]") !== null`);
			await browser.wait(`document.querySelector("[data-composer-footer] [data-sessions-location]") !== null`);
			await shot(`${name}-sesion`);
			await aligned(["[data-access]", "[data-sessions-location]"]);
			assert.equal(await browser.evaluate(`document.querySelector("[data-start-machine]") === null`), true);

			await page.open(`/?app=${CodingApp}`);
			await browser.wait(`document.querySelector("[data-start-machine]") !== null`);
			await shot(`${name}-inicio`);
			await aligned(["[data-access]", "[data-start-machine]"]);
			await browser.click("[data-start-machine]");
			await browser.wait(`document.querySelector("[data-start-machine-option='${machine}']") !== null`);
			await shot(`${name}-lista`);
			await browser.click(`[data-start-machine-option='${machine}']`);
			await browser.wait(`document.querySelector("[data-start-machine='${machine}']") !== null`);
			await browser.wait(`document.querySelector("[data-start-machines]:not([data-closed])") === null`);
			await shot(`${name}-elegida`);
			await browser.type("[data-composer-field] [contenteditable]", "hola");
			await browser.click("[data-composer-send]");
			await browser.wait(`location.pathname.includes("/w/")`);
			await browser.wait(`document.querySelector("[data-composer-footer] [data-sessions-location]") !== null`);
			const made = (await browser.evaluate(`location.pathname.split("/").at(-1)`)) as string;
			assert.equal((await page.locationOf(made))?.machine, machine);

			// A project: another machine is a new folder there, its own gives the project's folder back.
			const project = await page.make(Project, "Tienda", { folder: page.server.dataDir });
			await page.open(`/at/w/${project}?app=${CodingApp}`);
			await browser.wait(`document.querySelector("[data-start-machine]")?.dataset.startMachine.length > 0`);
			const own = await browser.evaluate(`document.querySelector("[data-start-machine]").dataset.startMachine`);
			assert.notEqual(own, machine);
			for (const chosen of [machine, own]) {
				await browser.click("[data-start-machine]");
				await browser.wait(`document.querySelector("[data-start-machine-option='${chosen}']") !== null`);
				if (chosen === own) await shot(`${name}-proyecto`);
				await browser.click(`[data-start-machine-option='${chosen}']`);
				await browser.wait(`document.querySelector("[data-start-machine='${chosen}']") !== null`);
				await browser.wait(`document.querySelector("[data-start-machines]:not([data-closed])") === null`);
			}
			await browser.wait(`document.querySelector("[data-coding-start-change-folder]") !== null`);
		} finally {
			await page.close(context);
		}
	});
