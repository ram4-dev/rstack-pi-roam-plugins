// What Pi's owner sees of a machine short of room, in RAM4's Inbox beside: in their language, and as a notice that
// stopped nobody. Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, LocaleChoice } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	DESKTOP,
	owner as machineOwner,
	type OpenedPage,
	openPage,
	PHONE,
	SHOTS,
} from "@earendil-works/pi-roam/v1/testing";
import { Strained } from "../contract.ts";
import { balancerPlugin } from "../plugin.ts";
import { asker, asServer, close, machine, start } from "./world.ts";

const INBOX = process.env.INBOX_DIR ?? fileURLToPath(new URL("../../pi-inbox/", import.meta.url));

for (const [language, size, viewport, colorScheme] of [
	["en", "desktop", DESKTOP, "light"],
	["es", "phone", PHONE, "dark"],
] as const)
	it(`says what is short and who fills it (${language}, ${size})`, { skip: BROWSER_SKIP }, async () => {
		await mkdir(SHOTS, { recursive: true });
		let page: OpenedPage | undefined;
		await start([INBOX], async (plugins) => {
			page = await openPage({ plugins, as: machineOwner, viewport, colorScheme }, context);
			return page.server;
		});
		const { browser, server, as: owner, open } = page!;
		try {
			await (await server.client(owner, context)).root(
				async (ctx) => (await ctx.get(LocaleChoice, {})).choose(language as never, ctx),
				context,
			);
			const mini = await machine("mini");
			const why = "0.6 GB of RAM available, under the 1 to be left free";
			const who = [
				{ what: "cargo build", ramGb: 4.9, session: asker, of: "Compila" },
				{ what: "node", ramGb: 2, session: null, of: "" },
			];
			const pi = await asServer(async (ctx) => {
				const things = await ctx.get(Things, {});
				const pi = await things.pi({}, ctx);
				const by = { kind: "plugin", plugin: balancerPlugin.name } as const;
				const input = { machine: mini, name: "mini", why, sessions: 2, who };
				await raiseAsServer(
					things,
					Strained,
					{ workspace: pi, input, why: "mini", by, key: "k", to: [owner.person] },
					ctx,
				);
				return pi;
			});
			await open(`/at/w/${pi}?app=${CodingApp}`);
			await browser.wait(`document.querySelector("[data-inbox-open]") !== null`);
			await browser.evaluate(`document.querySelector("[data-inbox-open]").click()`);
			await browser.wait(`document.querySelector("[data-inbox-row]") !== null`);
			const row = await browser.evaluate<string>(`document.querySelector("[data-inbox-row]").innerText`);
			assert.match(row, language === "es" ? /Te avisa/ : /Tells you/);
			assert.doesNotMatch(row, /Frenó|Stopped/);
			assert.match(row, language === "es" ? /0,6 GB de RAM disponibles/ : /0\.6 GB of RAM available/);
			await browser.screenshot(join(SHOTS, `strained-row-${size}.png`));
			await browser.evaluate(`document.querySelector("[data-inbox-row]").click()`);
			await browser.wait(`document.querySelector("[data-balancer-strained]") !== null`);
			const form = await browser.evaluate<string>(`document.querySelector("[data-balancer-strained]").innerText`);
			assert.match(form, /cargo build/);
			if (language === "es")
				assert.equal(
					await browser.evaluate(`document.body.innerText.includes("GB of RAM")`),
					false,
					"all in Spanish",
				);
			assert.match(
				form,
				language === "es" ? /menos de los 1 que deben quedar libres[\s\S]*no se sabe de qué sesión/ : /under the 1/,
			);
			await browser.settled("[data-balancer-strained]");
			await browser.screenshot(join(SHOTS, `strained-${size}.png`));
		} finally {
			await close();
		}
	});
