// A flock session that waits for a machine, in the collie's panel: on a computer and on a phone. With the real Balancer
// beside. Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, idOf, ThingsList, until, withTicks } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { BROWSER_SKIP, DESKTOP, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { captainPage } from "./issue-page.ts";

const BALANCER = process.env.BALANCER_DIR ?? fileURLToPath(new URL("../../pi-balancer/", import.meta.url));

for (const [size, viewport, scheme] of [
	["desktop", DESKTOP, "light"],
	["phone", PHONE, "dark"],
] as const)
	it(`shows it in the flock with its place and why (${size})`, { skip: BROWSER_SKIP }, async () => {
		const { BalancerKind } = await import(join(BALANCER, "contract.ts"));
		const page = await captainPage(viewport, ["ok"], {}, [BALANCER]);
		const { browser, server } = page;
		try {
			await server.host.root(async (ctx) => {
				const pi = await (await ctx.get(Things, {})).pi({}, ctx);
				const at = async (name: string) => {
					const { list } = await ctx.get(ThingsList, { workspace: pi, kind: name as never, from: "" });
					return (await until(list, ({ rows }) => rows.length > 0, ctx)).rows[0]!;
				};
				const thing = idOf(BalancerKind, await at(BalancerKind.name));
				const held = await ctx.get(BalancerKind.contract, { workspace: pi, thing } as never);
				const edit = withTicks(held as never, "edit" as never) as never as {
					setMachine: (args: object, ctx: object) => Promise<null>;
				};
				const rule = { receives: "on", minRamGb: 0, minDiskGb: 100_000, brake: false };
				await edit.setMachine({ machine: idOf(ThisDevice, await at(ThisDevice.name)), rule }, ctx);
			}, context);
			const started = await page.lead((book, ctx) =>
				book.startOrWait({ name: "Compilar la app", brief: "Go.", call: "1", ramGb: 2 }, ctx),
			);
			assert.equal(started.queued?.place, 1);
			await page.show();
			await browser.colorScheme(scheme);
			if (size === "phone") {
				await browser.wait(`document.querySelector("[data-captain-panel=plan]") !== null`);
				await browser.click("[data-captain-panel=plan]");
			}
			await browser.wait(`document.querySelector("[data-captain-tab=crew]")?.checkVisibility() === true`);
			await browser.click("[data-captain-tab=crew]");
			const row = `document.querySelector("[data-captain-waiting]")`;
			await browser.wait(`${row}?.innerText.includes("Compilar la app")`);
			const text = await browser.evaluate<string>(`${row}.innerText`);
			assert.match(text, /number 1|número 1/);
			assert.match(text, /GB of disk free/);
			assert.equal(await browser.evaluate(`document.documentElement.scrollWidth <= innerWidth`), true);
			await browser.settled("[data-captain-logbook]");
			await browser.screenshot(join(SHOTS, `waiting-${size}.png`));
		} finally {
			await page.close(context);
		}
	});
