// The rail over OpenCode's real catalog (136 ids, pi-ai's shipped ones for it) in a real browser, RAM4 look, in Spanish and
// dark. One viewport per process: a test server's machine answers are kept for the process, so the desktop and the phone
// each run alone. Run: CATALOG_VIEWPORT=escritorio|celular (default escritorio), with PI_ROAM_BROWSER_TESTS=1.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	LocaleChoice,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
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
const LOOK = fileURLToPath(new URL("../../pi-ram4-look/", import.meta.url));
const TRIGGER = "[data-providers-model-trigger]";
const CATALOG = (
	JSON.parse(readFileSync(new URL("./fixtures/opencode-catalog.json", import.meta.url), "utf8")) as {
		models: { id: string }[];
	}
).models.map(({ id }) => id);
const VIEWPORTS = { escritorio: DESKTOP, celular: PHONE } as const;
const which = (process.env.CATALOG_VIEWPORT ?? "escritorio") as keyof typeof VIEWPORTS;

async function start(viewport: Viewport) {
	await mkdir(SHOTS, { recursive: true });
	const page = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER, LOOK], as: owner, viewport }, context);
	const { browser } = page;
	const pi = await page.server.host.root(
		async (ctx: Ctx<PiRoamPrincipal>) => (await ctx.get(Things, {})).pi({}, ctx),
		context,
	);
	const provider = await testModelProvider(page.server, { workspace: pi, by: page.as }, context);
	const session = await page.server.host.root(async (ctx: Ctx<PiRoamPrincipal>) => {
		const things = await ctx.get(Things, {});
		const input = { model: { provider, model: ids.model("faux-thinking"), thinking: "medium" } };
		const by = { kind: "person", person: page.as.person } as const;
		return (
			await makeWorkspace(things, SessionWorkspace, { workspace: pi, name: "Catalogo", input, by } as never, ctx)
		).workspace;
	}, context);
	await page.server.host.root(
		async (ctx: Ctx<PiRoamPrincipal>) => (await ctx.get(LocaleChoice, {})).choose("es", ctx),
		context,
		{ principal: { kind: "person", person: page.as.person, name: page.as.name } },
	);
	// The card opens with an animation: the picture waits for it to settle.
	const shot = async (name: string) => {
		await new Promise((done) => setTimeout(done, 1200));
		await browser.screenshot(join(SHOTS, `${name}.png`));
	};
	return { ...page, session, shot };
}

/**
 * A home for the test's processes with OpenCode's real catalog: `opencode` in `.opencode/bin` answers `models` with the
 * ids in `catalog` (pi-ai's shipped ids for OpenCode, `fixtures/opencode-catalog.json`). Claude Code and Codex are this
 * user's own, linked in, so their sign-ins hold. Removed by `close`; the real home is not touched.
 */
async function catalogHome(catalog: readonly string[]): Promise<{ readonly home: string; close(): Promise<void> }> {
	const root = await mkdtemp(join(tmpdir(), "pi-picker-home-"));
	const home = join(root, "home");
	const bin = join(home, ".opencode", "bin");
	await mkdir(bin, { recursive: true });
	await mkdir(join(home, ".local", "bin"), { recursive: true });
	const list = join(root, "catalog.txt");
	await writeFile(list, `${catalog.join("\n")}\n`);
	await writeFile(
		join(bin, "opencode"),
		`#!/bin/sh\ncase "$1" in\n--version) echo "opencode v2.6.6" ;;\n-e) cat "${list}" ;;\n*) exit 1 ;;\nesac\n`,
		{ mode: 0o755 },
	);
	const real = homedir();
	for (const name of [".claude", ".claude.json", ".codex"]) await symlink(join(real, name), join(home, name));
	for (const name of ["claude", "codex"])
		await symlink(join(real, ".local", "bin", name), join(home, ".local", "bin", name));
	return { home, close: () => rm(root, { recursive: true, force: true }) };
}

it(
	`${which}: OpenCode's catalog in the rail: marks, the order, the name of what is browsed`,
	{ skip: BROWSER_SKIP },
	async () => {
		const name = which;
		const viewport: Viewport = VIEWPORTS[which];
		const fake = await catalogHome(CATALOG);
		const saved = process.env.HOME;
		process.env.HOME = fake.home;
		const page = await start(viewport);
		const { browser, shot, session } = page;
		try {
			await browser.colorScheme("dark");
			await page.open(`/at/w/${session}?app=${CodingApp}`);
			await browser.wait(`document.querySelector("${TRIGGER}") !== null`);
			await browser.click(TRIGGER);
			// OpenCode's models are asked for by the machine: wait until its companies are in the rail.
			await browser.wait(
				`document.querySelectorAll("[data-providers-stop]").length >= 15 && document.querySelector("[data-providers-stop=others]") !== null`,
			);
			const marks = await browser.evaluate<string[]>(
				`[...document.querySelectorAll("[data-providers-stop]")].map((stop) => { const mark = stop.firstElementChild; return mark.getAttribute("data-provider-mark") || "initials:" + mark.textContent; })`,
			);
			assert.equal(new Set(marks).size, marks.length, `no two marks alike: ${marks.join(" ")}`);
			const stops = await browser.evaluate<number>(`document.querySelectorAll("[data-providers-stop]").length`);
			console.log(`${name}: ${stops} stops, marks: ${marks.join(" ")}`);
			await shot(`catalogo-${name}-1-riel`);
			// The rail names a stop on hover and focus.
			// A pointer over a stop names it above the list: a real mouse move, through the browser.
			const box = await browser.box("[data-providers-stop=stepfun]");
			await browser.call("Input.dispatchMouseEvent", {
				type: "mouseMoved",
				x: box.x + box.width / 2,
				y: box.y + box.height / 2,
			});
			await browser.wait(`document.querySelector("[data-stop-name]").textContent === "StepFun"`);
			await shot(`catalogo-${name}-1b-nombre`);
			await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 });
			// OpenCode's own companies, the ones no maker names among them: Others, and a company that reads from a harness.
			await browser.evaluate(`document.querySelector("[data-providers-stop=others]").click()`);
			await browser.wait(`document.querySelector("[data-providers-runner='OpenCode']") !== null`);
			await browser.wait(`document.querySelector("[data-stop-name]").textContent === "Otros"`);
			await shot(`catalogo-${name}-2-otros`);
			await browser.evaluate(`document.querySelector("[data-providers-stop=google]").click()`);
			await browser.wait(`document.querySelector("[data-providers-runner='OpenCode']") !== null`);
			await shot(`catalogo-${name}-3-google`);
			await browser.wait(`document.querySelector("[data-stop-name]").textContent === "Google"`);
			await shot(`catalogo-${name}-4-google-nombre`);
		} finally {
			await page.close(context);
			process.env.HOME = saved;
			await fake.close();
		}
	},
);
