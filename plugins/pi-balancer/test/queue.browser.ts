// The queue in the balancer's Settings, on a computer and on a phone.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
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
import { ask, asServer, close, machine, start, writeDispatch } from "./world.ts";

for (const [size, viewport, colorScheme] of [
	["desktop", DESKTOP, "light"],
	["phone", PHONE, "dark"],
] as const)
	it(`shows who waits, moves and cancels one (${size})`, { skip: BROWSER_SKIP }, async () => {
		await mkdir(SHOTS, { recursive: true });
		let page: OpenedPage | undefined;
		await start([], async (plugins) => {
			page = await openPage({ plugins, as: machineOwner, viewport, colorScheme }, context);
			return page.server;
		});
		const { browser, open } = page!;
		const shot = (name: string) => browser.screenshot(join(SHOTS, `balancer-${name}-${size}.png`));
		const waiting = () => asServer(async (ctx) => (await ctx.get(BalancerStore, {})).waiting({}, ctx));
		const names = async () => (await waiting()).map(({ name }) => name);
		try {
			await machine("mini", { ramGb: 2.1, totalGb: 8 });
			await machine("oficina", { ramGb: 3 });
			await writeDispatch({
				machines: { mini: { roles: ["worker"] }, oficina: { roles: ["worker"] } },
				minFree: { ramGb: 2.5 },
			});
			await ask({ name: "Compilar la app", repo: "acme/tienda", ramGb: 5 });
			await ask({ name: "Arreglar el carrito", repo: "acme/tienda" });
			await ask({ name: "Pago caído", priority: "high" });
			const { pi, thing } = await asServer(async (ctx) => {
				const pi = await (await ctx.get(Things, {})).pi({}, ctx);
				const list = await ctx.get(ThingsList, { workspace: pi, kind: BalancerKind.name, from: "" });
				const { rows } = await until(list.list, (all) => all.rows.length > 0, ctx);
				return { pi, thing: idOf(BalancerKind, rows[0]!)! };
			});
			await open(targetPath([pi], { kind: "thing", workspace: pi, thing }, { kind: "settings" }));
			const rows = "[...document.querySelectorAll('[data-balancer-waiting]')]";
			await browser.wait(`${rows}.length === 3`);
			await browser.settled("[data-balancer-settings]");
			await shot("queue");
			assert.deepEqual(await names(), ["Pago caído", "Compilar la app", "Arreglar el carrito"]);
			const third = (await waiting())[2]!.id;
			await browser.click(`[data-balancer-waiting="${third}"]`);
			await browser.wait(`document.querySelector("[data-balancer-waiting-sheet]") !== null`);
			await browser.settled("[data-balancer-waiting-sheet]");
			await shot("queued");
			await browser.click('[data-balancer-move="first"]');
			await browser.wait(`${rows}[0].innerText.includes("carrito")`);
			await browser.click("[data-balancer-cancel]");
			await browser.wait(`${rows}.length === 2`);
			assert.deepEqual(await names(), ["Pago caído", "Compilar la app"]);
		} finally {
			await close();
		}
	});
