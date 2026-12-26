// The reports a collie has not seen to, in the flock's tab and in the Inbox: on a computer and on a phone. With the real
// Inbox beside. Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	epochNow,
	epochPlus,
	idOf,
	sessionOf,
	ThingsList,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, DESKTOP, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { LogbookKind } from "../contract.ts";
import { OwedDesk } from "../owed-contract.ts";
import { captainPage } from "./issue-page.ts";

const INBOX = fileURLToPath(new URL("../../pi-inbox/", import.meta.url));
const BESIDE = [INBOX, ...(process.env.SHEEP_LOOK ?? "").split(":").filter(Boolean)];
const FLOCK = [
	["Pago con tarjeta", "Quedó andando con tarjeta. Falta saber si cobramos en pesos o en dólares."],
	["Carrito nuevo", "Listo: el carrito guarda lo que elegiste. PR #12, con las pruebas en verde."],
	["Diseño de envíos", "El diseño está. Para seguir necesito los precios del carrito nuevo."],
	["Reseñas", "Terminé la primera parte. Conviene mirar los números en unos días."],
] as const;

for (const [size, viewport] of [
	["desktop", DESKTOP],
	["phone", PHONE],
] as const)
	it(`shows what waits, since when, and takes a person's word (${size})`, { skip: BROWSER_SKIP }, async () => {
		const page = await captainPage(viewport, ["ok"], {}, BESIDE);
		const { browser, server, home } = page;
		const asServer = <T>(fn: Parameters<typeof server.host.root<T>>[0]) => server.host.root(fn, context);
		const crewTab = async () => {
			await page.show();
			if (size === "phone") {
				await browser.wait(`document.querySelector("[data-captain-panel=plan]") !== null`);
				await browser.click("[data-captain-panel=plan]");
			}
			await browser.wait(`document.querySelector("[data-captain-tab=crew]")?.checkVisibility() === true`);
			await browser.click("[data-captain-tab=crew]");
		};
		const shot = async (name: string, over: string) => {
			await browser.settled(over);
			assert.equal(await browser.evaluate(`document.documentElement.scrollWidth <= innerWidth`), true);
			await browser.screenshot(join(SHOTS, `owed-${name}-${size}.png`));
		};
		try {
			const thing = await asServer(async (ctx) => {
				const { list } = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
				return idOf(LogbookKind, (await until(list, ({ rows }) => rows.length > 0, ctx)).rows[0]!)!;
			});
			const sessions = [];
			for (const [name, text] of FLOCK) {
				const session = await asServer(async (ctx) => {
					const by = { kind: "person", person: page.as.person } as const;
					const made = { workspace: home, name, input: {}, by };
					return sessionOf(
						(await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, made, ctx)).workspace,
					);
				});
				sessions.push(session);
				await server.host.root(
					async (ctx) =>
						withTicks(await ctx.get(LogbookKind.contract, { workspace: session, thing }), "work")!.report(
							{ run: `${session}:1`, outcome: "answered", text },
							ctx,
						),
					context,
					{ principal: { kind: "worker", session } },
				);
			}
			const [pay, cart, design, reviews] = sessions as [(typeof sessions)[0], ...typeof sessions];
			const until9 = new Date(Date.now() + 3 * 86_400_000).toISOString();
			// Each is seen to once the collie has it.
			for (let tries = 0; ; tries++) {
				const said = await page.lead((book, ctx) =>
					book.attend(
						{
							reports: [
								{ session: pay!, state: "owner", note: "¿Cobramos en pesos o en dólares?" },
								{ session: design!, state: "session", on: cart!, note: "Los precios del carrito" },
								{ session: reviews!, state: "date", until: until9, note: "Mirar los números" },
							],
						},
						ctx,
					),
				);
				if (said.every(({ ok }) => ok)) break;
				assert.ok(tries < 100);
				await new Promise((resolve) => setTimeout(resolve, 100));
			}
			await crewTab();
			const states = `[...document.querySelectorAll("[data-captain-owed]")].map((each) => each.dataset.captainOwed).sort().join()`;
			await browser.wait(`${states} === "date,open,owner,session"`);
			const words = await browser.evaluate<string>(`document.querySelector("[data-captain-logbook]").innerText`);
			assert.match(words, /¿Cobramos en pesos o en dólares\?/);
			assert.match(words, /(Waits for|Espera a) Carrito nuevo/);
			for (const scheme of ["light", "dark"] as const) {
				await browser.colorScheme(scheme);
				await shot(`flock-${scheme}`, "[data-captain-logbook]");
			}
			await browser.click("[data-captain-tab=setup]");
			await browser.wait(
				`/10 (minutes|minutos)[\\s\\S]*1 (hour|hora)/.test(document.querySelector("[data-captain-logbook]").innerText)`,
			);
			await shot("setup", "[data-captain-logbook]");
			// Its owner is told of the one nobody saw to, in Pi's Inbox; and of the question, in the Inbox beside.
			await asServer(async (ctx) =>
				(await ctx.get(OwedDesk, { thing })).look({ home, now: epochPlus(epochNow(), 61 * 60_000) }, ctx),
			);
			const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
			await page.open(`/at/w/${pi}?app=${CodingApp}`);
			if (size === "desktop") {
				await browser.wait(`document.querySelector("[data-inbox-open]") !== null`);
				await browser.evaluate(`document.querySelector("[data-inbox-open]").click()`);
				await browser.wait(`document.querySelectorAll("[data-inbox-row]").length >= 2`);
				await browser.wait(`document.querySelector("[data-inbox-list]").innerText.includes("¿Cobramos en pesos")`);
				await shot("inbox", "[data-inbox-list]");
				await browser.evaluate(
					`[...document.querySelectorAll("[data-inbox-row][data-source=agents]")].at(0).click()`,
				);
				await browser.wait(`document.querySelector("[data-captain-unattended]") !== null`);
				await browser.wait(
					`document.querySelector("[data-captain-unattended]").innerText.includes("Carrito nuevo")`,
				);
				await shot("alert", "[data-captain-unattended]");
			}
			await crewTab();
			// What waited for a session that isn't at work came back by then.
			await browser.wait(`${states} === "date,open,open,owner"`);
			await browser.click(`[data-captain-owed=open] [data-captain-owed-mark]`);
			await browser.wait(`${states} === "date,open,owner"`);
			await browser.click(`[data-captain-owed=open] [data-captain-owed-mark]`);
			await browser.wait(`${states} === "date,owner"`);
			assert.equal(await browser.evaluate(`document.querySelector("[data-captain-owed-count]")`), null);
		} finally {
			await page.close(context);
		}
	});
