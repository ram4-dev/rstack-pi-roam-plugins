// The update from 0.1.1 under an open page, as `pi-roam apply` rolls it out, with workspaces made and with none.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP } from "@earendil-works/pi-roam/v1/testing";
import { start } from "./browser.ts";
import { NO_REAL, ROOT } from "./real.ts";

/** 0.1.1, as Rama has it. */
const BEFORE = "2de4aa9";
const git = (...args: string[]) => execFileSync("git", ["-C", ROOT, ...args], { stdio: ["ignore", "pipe", "ignore"] });
const missing = (() => {
	try {
		git("cat-file", "-e", BEFORE);
		return false;
	} catch {
		return `no ${BEFORE} in this clone`;
	}
})();

for (const [name, withSpaces] of [
	["with two workspaces", true],
	["with none", false],
] as const)
	it(`updates 0.1.1 ${name}, the page open`, { skip: BROWSER_SKIP || NO_REAL || missing }, async () => {
		const p = await start(
			DESKTOP,
			async (w, server) => {
				const folder = join(server.userRoot, "pi-workspaces");
				await mkdir(folder, { recursive: true });
				execFileSync("tar", ["x", "-C", folder], { input: git("archive", BEFORE) });
				await server.apply(context);
				const suelta = await w.session(w.root, "Suelta");
				const spaces: WorkspaceId[] = [];
				if (withSpaces) {
					spaces.push(await w.space("Casa", "book", "green"), await w.space("Trabajo", "code", "violet"));
					await w.session(spaces[0]!, "En casa");
				}
				return { made: { folder, suelta, spaces } };
			},
			"light",
			[],
		);
		const { browser, w, made, has, inRail, notInRail } = p;
		try {
			await p.openCoding();
			await has(withSpaces ? "[data-space]" : "[data-spaces-first]");
			await inRail("Suelta");
			await browser.evaluate("window.samePage = true");

			await rm(made.folder, { recursive: true });
			await cp(ROOT, made.folder, {
				recursive: true,
				filter: (path) => !/\/(node_modules|\.git)(\/|$)/.test(path),
			});
			await p.server.apply(context);
			await has(`[data-space="${w.root}"]`);
			await p.isAt(w.root);
			assert.deepEqual(
				await browser.evaluate(`[...document.querySelectorAll("[data-space]")].map((each) => each.dataset.space)`),
				[w.root, ...made.spaces],
			);
			assert.equal(await browser.evaluate("window.samePage"), true, "without a reload");
			await inRail("Suelta");
			const [casa] = made.spaces;
			if (casa !== undefined) {
				await has(`[data-space="${casa}"] [data-color="green"]`);
				await browser.click(`[data-space="${casa}"]`);
				await p.isAt(casa);
				await inRail("En casa");
				await notInRail("Suelta");
			}
			assert.deepEqual(p.server.errors, []);
		} finally {
			await p.end();
		}
	});
