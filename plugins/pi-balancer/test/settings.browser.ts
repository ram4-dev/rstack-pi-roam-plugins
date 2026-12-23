// The balancer's Settings in a real browser, over a real server. Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, idOf, ThingsList, until } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	DESKTOP,
	owner as machineOwner,
	type OpenedPage,
	openPage,
	PHONE,
	SHOTS,
	targetPath,
} from "@earendil-works/pi-roam/v1/testing";
import { BalancerKind } from "../contract.ts";
import { BalancerStore } from "../store.ts";
import { allow, asOwner, asServer, close, dispatchFile, machine, start, writeDispatch } from "./world.ts";

it(
	"sets a machine, sees one still open to agents, and shows rstack's file, which decides once it is there",
	{ skip: BROWSER_SKIP },
	async () => {
		await mkdir(SHOTS, { recursive: true });
		let page: OpenedPage | undefined;
		await start([], async (plugins) => {
			page = await openPage({ plugins, as: machineOwner, viewport: DESKTOP }, context);
			return page.server;
		});
		const { browser, open } = page!;
		const shot = (name: string) => browser.screenshot(join(SHOTS, `balancer-${name}.png`));
		const config = () => asOwner(async (edit) => edit.config.value);
		try {
			const taller = await machine("taller");
			await allow(taller, { priority: "high", maxSessions: 3 });
			const oracle = await machine("oracle");
			const patio = await machine("patio");
			// Setting one asks them all what they are made of.
			await allow(taller, { paused: false });
			const { pi, thing } = await asServer(async (ctx) => {
				const pi = await (await ctx.get(Things, {})).pi({}, ctx);
				const list = await ctx.get(ThingsList, { workspace: pi, kind: BalancerKind.name, from: "" });
				const { rows } = await until(list.list, (all) => all.rows.length > 0, ctx);
				return { pi, thing: idOf(BalancerKind, rows[0]!)! };
			});
			await open(targetPath([pi], { kind: "thing", workspace: pi, thing }, { kind: "settings" }));
			const row = (id: string) => `[data-balancer-machine="${id}"]`;
			await browser.wait(`document.querySelector('${row(patio)}') !== null`);
			await browser.settled("[data-balancer-settings]");
			await shot("settings");
			// Never, from its sheet: the agents' Work there is told at once.
			await browser.click(row(patio));
			await browser.wait(`document.querySelector("[data-balancer-sheet]") !== null`);
			// Automatic, and where its number comes from: the test's machines tell 4 cores and 16 GB.
			await browser.wait(`document.querySelector('[data-balancer-limit="maxSessions"]').innerText.includes("8")`);
			await browser.wait(`document.querySelector("[data-balancer-auto]").innerText.includes("16 GB")`);
			await browser.settled("[data-balancer-sheet]");
			await shot("machine");
			await browser.click("[data-balancer-receives] button");
			await browser.click('[data-pick-option="never"]');
			await browser.wait(`document.querySelector("[data-balancer-still-allowed]")?.innerText.includes("patio")`);
			assert.equal((await config()).machines[patio]!.receives, "never");
			await browser.escape();
			await browser.wait(`document.querySelector("[data-balancer-sheet]") === null`);
			// An exception of its own.
			await browser.click("[data-balancer-add-repo]");
			await browser.type("[data-balancer-repo-name]", "acme/otro");
			await browser.settled("[data-balancer-repo-sheet]");
			await shot("repo");
			await browser.click("[data-balancer-repo-save]");
			await browser.wait(`document.querySelector('[data-balancer-repo="acme/otro"]') !== null`);
			await allow(oracle);
			// Another machine answers for one: told, and settled from its sheet.
			await asServer(async (ctx) => {
				const store = await ctx.get(BalancerStore, {});
				for (const identity of ["before", "after"])
					await store.confirm({ told: [{ machine: oracle, identity }], set: [oracle], hardware: [] }, ctx);
			});
			await browser.wait(`document.querySelector("[data-balancer-changed]")?.innerText.includes("oracle")`);
			assert.equal((await config()).machines[oracle]!.receives, "off");
			await browser.click(row(oracle));
			await browser.settled("[data-balancer-sheet]");
			await shot("changed");
			await browser.click("[data-balancer-settle]");
			await browser.wait(`document.querySelector("[data-balancer-changed]") === null`);
			await browser.escape();
			await browser.wait(`document.querySelector("[data-balancer-sheet]") === null`);
			// rstack's file appears: it decides, says so, and what it says can only be read here.
			const file = {
				machines: { oracle: { roles: ["worker", "verifier"], maxSessions: 1 }, ausente: { roles: ["worker"] } },
				minFree: { ramGb: 2 },
				verifier: { separateMachine: true },
				repos: { "acme/tienda": { oracle: "low" } },
			};
			await writeDispatch(file);
			await browser.wait(`document.querySelector('[data-balancer-file="ok"]') !== null`);
			await browser.wait(`document.querySelector("[data-balancer-unmatched]")?.innerText.includes("ausente")`);
			await browser.wait(`document.querySelector('[data-balancer-repo="acme/tienda"]') !== null`);
			assert.equal(await browser.evaluate(`document.querySelector("[data-balancer-add-repo]")`), null);
			await browser.evaluate("window.scrollTo(0, 0)");
			await browser.settled("[data-balancer-settings]");
			await shot("file");
			await browser.click(row(oracle));
			await browser.wait(`document.querySelector("[data-balancer-never]") !== null`);
			await browser.settled("[data-balancer-sheet]");
			await shot("file-machine");
			assert.equal(
				await browser.evaluate(`document.querySelector('[data-balancer-limit="maxSessions"] button')`),
				null,
			);
			assert.equal(
				await browser.evaluate(`document.querySelector("[data-balancer-priority] button") === null`),
				false,
			);
			// When it is busy is set here with the file too.
			for (const [name, value] of [
				["cpuPercent", 50],
				["ramGb", 7],
			]) {
				await browser.click(`[data-balancer-busy="${name}"] button`);
				await browser.click(`[data-pick-option="${value}"]`);
				await browser.wait(
					`document.querySelector('[data-balancer-busy="${name}"]').innerText.includes("${value}")`,
				);
			}
			assert.deepEqual(await asOwner(async (edit) => edit.busy.value[oracle]), { cpuPercent: 50, ramGb: 7 });
			await browser.wait(`document.querySelector('${row(oracle)}').innerText.includes("not with CPU over 50%")`);
			await browser.click("[data-balancer-never]");
			await browser.wait(`document.querySelector('${row(oracle)}').innerText.includes("Never")`);
			assert.equal((await config()).machines[oracle]!.receives, "never");
			await browser.escape();
			await browser.wait(`document.querySelector("[data-balancer-sheet]") === null`);
			// Broken, then deleted: told, holding with what it said, until a person goes back to the settings here.
			await writeDispatch("{");
			await browser.wait(`document.querySelector("[data-balancer-file-problem]") !== null`);
			await shot("file-broken");
			await rm(dispatchFile());
			await browser.click("[data-balancer-forget-file]");
			await browser.wait(`document.querySelector("[data-balancer-file]") === null`);
			await browser.size(PHONE);
			await browser.settled("[data-balancer-settings]");
			await shot("phone");
			assert.deepEqual(browser.errors, []);
		} finally {
			await page?.close(context);
			await close();
		}
	},
);
